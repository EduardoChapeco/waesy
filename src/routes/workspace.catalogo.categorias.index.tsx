import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Plus, Edit, RotateCcw, ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import { useState, useMemo } from "react";
import { toast } from "sonner";

import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { listCategories, updateCategory, deleteCategory, reorderCategories } from "@/services/admin-catalog.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { ErrorState } from "@/components/state/states";

export const Route = createFileRoute("/workspace/catalogo/categorias/")({
 staleTime: 60_000,
 gcTime: 300_000,
 head: () => ({ meta: [{ title: "Categorias | Workspace Waesy" }] }),
 loader: async ({ context }) => {
 try {
 const [catsRes, storeRes] = await Promise.all([
 listCategories(),
 ensureWorkspaceStoreSettings((context as any)?.queryClient),
 ]);
 return {
 categories: catsRes || [],
 store: storeRes || null,
 loadError: null as string | null,
 };
 } catch (err: any) {
 return {
 categories: [],
 store: null,
 loadError: err?.message || "Não foi possível carregar as categorias.",
 };
 }
 },
 component: AdminCategoriesPage,
});

interface CategoriesViewProps {
  filteredCategories: any[];
  categories: any[];
  canReorder: boolean;
  onUpdateStatus: (id: string, newStatus: "active" | "inactive" | "archived") => Promise<void>;
  onNavigateEdit: (id: string) => void;
  onRequestDelete: (cat: any) => void;
  onMoveOrder: (id: string, direction: "up" | "down") => Promise<void>;
}

function CategoriesMobileView({
  filteredCategories,
  categories,
  canReorder,
  onUpdateStatus,
  onNavigateEdit,
  onRequestDelete,
  onMoveOrder,
}: CategoriesViewProps) {
  return (
    <div className="space-y-3">
      {filteredCategories.map((cat: any, idx: number) => {
        const parentCat = cat.parent_id
          ? categories.find((c: any) => c.id === cat.parent_id)
          : null;

        return (
          <div
            key={cat.id}
            className="p-4 rounded-lg bg-card border border-border/50 shadow-2xs space-y-4 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {cat.cover_url ? (
                  <img
                    src={cat.cover_url}
                    alt={cat.name}
                    className="size-12 rounded-lg object-cover shrink-0 border border-border/40"
                  />
                ) : (
                  <div className="size-12 rounded-lg bg-muted/60 border border-border/40 flex items-center justify-center shrink-0 text-muted-foreground font-bold text-sm">
                    {cat.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h4 className="text-base font-bold text-foreground break-words text-wrap leading-tight whitespace-normal">
                    {cat.name}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <span className="text-xs font-mono text-muted-foreground break-all">
                      /{cat.slug}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-muted-foreground">
                      {cat.product_count ?? 0} item(ns)
                    </span>
                    {parentCat && (
                      <span className="text-xs text-muted-foreground bg-muted/40 px-2 py-1 rounded-md break-words text-wrap leading-normal">
                        Sub de: {parentCat.name}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <Badge
                variant={
                  cat.status === "active"
                    ? "default"
                    : cat.status === "archived"
                    ? "outline"
                    : "secondary"
                }
                className="text-xs font-semibold px-3 py-1 rounded-full shrink-0"
              >
                {cat.status === "active"
                  ? "Ativa"
                  : cat.status === "inactive"
                  ? "Oculta"
                  : "Arquivada"}
              </Badge>
            </div>

            {/* Ações Móveis Ergonômicas (44px min height) */}
            <div className="flex items-center gap-2 pt-1 border-t border-border/30">
              {canReorder && (
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={idx === 0}
                    aria-label={`Mover ${cat.name} para cima`}
                    onClick={() => onMoveOrder(cat.id, "up")}
                    className="size-11 min-h-11 min-w-11 rounded-lg border-border/60"
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={idx === filteredCategories.length - 1}
                    aria-label={`Mover ${cat.name} para baixo`}
                    onClick={() => onMoveOrder(cat.id, "down")}
                    className="size-11 min-h-11 min-w-11 rounded-lg border-border/60"
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                </div>
              )}
              <Button
                asChild
                variant="outline"
                className="flex-1 h-11 min-h-11 rounded-lg text-sm font-semibold gap-2 border-border/60 hover:bg-muted cursor-pointer"
              >
                <Link to={`/workspace/catalogo/categorias/${cat.id}` as any}>
                  <Edit className="size-4 text-muted-foreground" />
                  <span>Editar</span>
                </Link>
              </Button>

              <CrudActionsMenu
                triggerVariant="outline"
                triggerClassName="h-11 min-h-11 px-4 rounded-lg border-border/60 hover:bg-muted"
                onEdit={() => onNavigateEdit(cat.id)}
                onToggleStatus={() =>
                  onUpdateStatus(cat.id, cat.status === "active" ? "inactive" : "active")
                }
                statusLabel={cat.status === "active" ? "Ocultar Categoria" : "Ativar Categoria"}
                onArchive={cat.status !== "archived" ? () => onUpdateStatus(cat.id, "archived") : undefined}
                archiveTitle={`Arquivar "${cat.name}"?`}
                archiveDescription="A categoria será movida para o arquivo morto e seus produtos não aparecerão agrupados nesta aba na vitrine pública."
                customActions={[
                  ...(cat.status === "archived"
                    ? [
                        {
                          label: "Restaurar Categoria",
                          icon: RotateCcw,
                          onClick: () => onUpdateStatus(cat.id, "active"),
                        },
                      ]
                    : []),
                  {
                    label: "Excluir permanentemente",
                    icon: Trash2,
                    onClick: () => onRequestDelete(cat),
                  },
                ]}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CategoriesDesktopView({
  filteredCategories,
  categories,
  canReorder,
  onUpdateStatus,
  onNavigateEdit,
  onRequestDelete,
  onMoveOrder,
}: CategoriesViewProps) {
  return (
    <div className="rounded-lg overflow-hidden bg-card border border-border/40 shadow-2xs">
      <div className="overflow-x-auto scroll-area-carousel no-scrollbar">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-24 font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">
                Ordem
              </TableHead>
              <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">
                Nome da Categoria
              </TableHead>
              <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">
                Slug URL
              </TableHead>
              <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">
                Itens
              </TableHead>
              <TableHead className="font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">
                Status
              </TableHead>
              <TableHead className="w-24 text-right font-bold text-xs uppercase tracking-wider text-muted-foreground py-4">
                Ações
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredCategories.map((cat: any, idx: number) => (
              <TableRow key={cat.id} className="hover:bg-muted/30 transition-colors">
                <TableCell className="py-4">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={!canReorder || idx === 0}
                      aria-label={`Mover ${cat.name} para cima`}
                      onClick={() => onMoveOrder(cat.id, "up")}
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg"
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={!canReorder || idx === filteredCategories.length - 1}
                      aria-label={`Mover ${cat.name} para baixo`}
                      onClick={() => onMoveOrder(cat.id, "down")}
                      className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 rounded-lg"
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                  </div>
                </TableCell>
                <TableCell className="font-semibold text-sm text-foreground py-4">
                  <div className="flex items-center gap-3">
                    {cat.cover_url ? (
                      <img
                        src={cat.cover_url}
                        alt={cat.name}
                        className="size-9 rounded-lg object-cover border border-border/30"
                      />
                    ) : (
                      <div className="size-9 rounded-lg bg-muted/60 border border-border/40 flex items-center justify-center text-xs font-bold text-muted-foreground">
                        {cat.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="flex flex-col">
                      <Link
                        to={`/workspace/catalogo/categorias/${cat.id}` as any}
                        className="font-bold text-foreground hover:underline break-words text-wrap leading-tight whitespace-normal"
                      >
                        {cat.name}
                      </Link>
                      {cat.parent_id && (
                        <span className="text-xs text-muted-foreground font-normal break-words text-wrap leading-normal">
                          Subcategoria de{" "}
                          {categories.find((c: any) => c.id === cat.parent_id)?.name || "outra"}
                        </span>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground font-mono text-xs py-4">
                  /{cat.slug}
                </TableCell>
                <TableCell className="text-muted-foreground font-mono tabular-nums text-xs py-4">
                  {cat.product_count ?? 0}
                </TableCell>
                <TableCell className="py-4">
                  <Badge
                    variant={
                      cat.status === "active"
                        ? "default"
                        : cat.status === "archived"
                        ? "outline"
                        : "secondary"
                    }
                    className="text-xs font-semibold px-3 py-1 rounded-full"
                  >
                    {cat.status === "active"
                      ? "Ativa"
                      : cat.status === "inactive"
                      ? "Oculta"
                      : "Arquivada"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right py-4">
                  <CrudActionsMenu
                    onEdit={() => onNavigateEdit(cat.id)}
                    onToggleStatus={() =>
                      onUpdateStatus(cat.id, cat.status === "active" ? "inactive" : "active")
                    }
                    statusLabel={cat.status === "active" ? "Ocultar Categoria" : "Ativar Categoria"}
                    onArchive={cat.status !== "archived" ? () => onUpdateStatus(cat.id, "archived") : undefined}
                    archiveTitle={`Arquivar "${cat.name}"?`}
                    archiveDescription="A categoria será movida para o arquivo morto e seus produtos não aparecerão agrupados nesta aba na vitrine pública."
                    customActions={[
                      ...(cat.status === "archived"
                        ? [
                            {
                              label: "Restaurar Categoria",
                              icon: RotateCcw,
                              onClick: () => onUpdateStatus(cat.id, "active"),
                            },
                          ]
                        : []),
                      {
                        label: "Excluir permanentemente",
                        icon: Trash2,
                        onClick: () => onRequestDelete(cat),
                      },
                    ]}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function AdminCategoriesPage() {
  const { categories: initialCategories = [], store, loadError = null } = ((Route.useLoaderData?.() as any) || {});
  const semantics = getNicheSemantics(store);
  const router = useRouter();
  const { isCompact } = useWindowSizeClass();
  const isMobile = isCompact;
  const [categories, setCategories] = useState<any[]>(initialCategories);
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "archived">("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [deletingCategory, setDeletingCategory] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const activeCategoriesCount = categories.filter((c: any) => c.status !== "archived").length;
  const inactiveCategoriesCount = categories.filter((c: any) => c.status === "inactive").length;
  const archivedCategoriesCount = categories.filter((c: any) => c.status === "archived").length;

  const filteredCategories = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return categories.filter((c: any) => {
      const matchesSearch =
        c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === "active"
          ? c.status !== "archived"
          : c.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [categories, searchQuery, statusFilter]);

  const canReorder = statusFilter === "active" && !searchQuery.trim();

  const handleUpdateStatus = async (id: string, newStatus: "active" | "inactive" | "archived") => {
    const prev = categories;
    setCategories((cur) => cur.map((c: any) => (c.id === id ? { ...c, status: newStatus } : c)));
    try {
      const res = await updateCategory({ data: { id, status: newStatus } });
      if (res) {
        toast.success(
          newStatus === "archived"
            ? "Categoria arquivada com sucesso!"
            : newStatus === "inactive"
              ? "Categoria ocultada da vitrine."
              : "Categoria reativada/atualizada!",
        );
        router.invalidate();
      } else {
        setCategories(prev);
        toast.error("Erro ao atualizar categoria.");
      }
    } catch (err: any) {
      setCategories(prev);
      toast.error(err?.message || "Erro inesperado ao atualizar status.");
    }
  };

  const handleMoveOrder = async (id: string, direction: "up" | "down") => {
    const idx = filteredCategories.findIndex((c: any) => c.id === id);
    if (idx < 0) return;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= filteredCategories.length) return;
    const nextActive = [...filteredCategories];
    const [moved] = nextActive.splice(idx, 1);
    nextActive.splice(swapIdx, 0, moved);
    const archived = categories.filter((c: any) => c.status === "archived");
    const prev = categories;
    setCategories([...nextActive, ...archived]);
    try {
      await reorderCategories({ data: { orderedIds: nextActive.map((c: any) => c.id) } });
      toast.success("Ordem atualizada.");
    } catch (err: any) {
      setCategories(prev);
      toast.error(err?.message || "Erro ao reordenar categorias.");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCategory?.id) return;
    setIsDeleting(true);
    try {
      await deleteCategory({ data: { id: deletingCategory.id } });
      setCategories((prev) => prev.filter((c: any) => c.id !== deletingCategory.id));
      toast.success(`Categoria "${deletingCategory.name}" excluída.`);
      setDeletingCategory(null);
      router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao excluir categoria.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="w-full px-0 sm:px-0 space-y-6 pb-20 animate-in fade-in duration-200">
      <WorkspaceCanonicalToolbar
        tabs={[
          { id: "active", label: "Ativas", count: activeCategoriesCount },
          { id: "inactive", label: "Ocultas", count: inactiveCategoriesCount },
          { id: "archived", label: "Arquivo Morto", count: archivedCategoriesCount },
        ]}
        activeTab={statusFilter}
        onTabChange={(val) => setStatusFilter(val as "active" | "inactive" | "archived")}
        searchPlaceholder="Buscar por nome ou slug..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        primaryAction={{
          label: semantics.newCategoryAction,
          icon: Plus,
          onClick: () => router.navigate({ to: "/workspace/catalogo/categorias/novo" }),
        }}
      />

      {loadError ? (
        <ErrorState
          title="Erro ao carregar categorias"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      ) : filteredCategories.length === 0 ? (
        <div className="py-16 text-center rounded-lg border border-border/40 bg-card space-y-4 px-4">
          <div className="size-14 rounded-lg bg-muted flex items-center justify-center mx-auto text-muted-foreground">
            <Plus className="size-6" />
          </div>
          <div className="space-y-2">
            <h3 className="text-base sm:text-lg font-bold text-foreground">
              {statusFilter === "active"
                ? "Nenhuma categoria cadastrada"
                : statusFilter === "inactive"
                  ? "Nenhuma categoria oculta"
                  : "Nenhuma categoria no arquivo morto"}
            </h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              Crie categorias para estruturar {semantics.itemPlural.toLowerCase()} com navegação rápida.
            </p>
          </div>
          {statusFilter === "active" && (
            <Button
              asChild
              className="h-11 min-h-11 px-6 rounded-lg font-bold text-sm gap-2 bg-primary text-primary-foreground cursor-pointer shadow-xs"
            >
              <Link to="/workspace/catalogo/categorias/novo">
                <Plus className="size-4" />
                <span>Criar Primeira Categoria</span>
              </Link>
            </Button>
          )}
        </div>
      ) : isMobile ? (
        <CategoriesMobileView
          filteredCategories={filteredCategories}
          categories={categories}
          canReorder={canReorder}
          onUpdateStatus={handleUpdateStatus}
          onNavigateEdit={(id) => router.navigate({ to: `/workspace/catalogo/categorias/${id}` as any })}
          onRequestDelete={setDeletingCategory}
          onMoveOrder={handleMoveOrder}
        />
      ) : (
        <CategoriesDesktopView
          filteredCategories={filteredCategories}
          categories={categories}
          canReorder={canReorder}
          onUpdateStatus={handleUpdateStatus}
          onNavigateEdit={(id) => router.navigate({ to: `/workspace/catalogo/categorias/${id}` as any })}
          onRequestDelete={setDeletingCategory}
          onMoveOrder={handleMoveOrder}
        />
      )}

      <Dialog
        open={!!deletingCategory}
        onOpenChange={(open) => {
          if (!open) setDeletingCategory(null);
        }}
      >
        <DialogContent className="max-w-sm pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Excluir categoria?</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2 text-xs text-muted-foreground">
            <p>
              A categoria <strong className="text-foreground">{deletingCategory?.name}</strong> será excluída permanentemente.
            </p>
            {(deletingCategory?.product_count ?? 0) > 0 ? (
              <p>
                Os <strong className="text-foreground">{deletingCategory?.product_count}</strong> item(ns) vinculados não serão apagados — ficarão em <strong className="text-foreground">Sem categoria</strong>.
              </p>
            ) : (
              <p>Nenhum item está vinculado a esta categoria.</p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => setDeletingCategory(null)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              {isDeleting ? "Excluindo..." : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
