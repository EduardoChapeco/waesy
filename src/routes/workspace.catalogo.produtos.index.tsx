import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { Plus, Search, MoreVertical, Copy, Eye, Edit3, Archive, CheckCircle2, FileText, Trash2, Download, Upload, Package, Filter, Layers, Palette, Globe, ArrowUpRight, List, LayoutGrid, Star, Store, Columns2, Settings2, ArrowUp, ArrowDown, EyeOff, BookOpen, Users } from "lucide-react";
import { ClassifiedImportModal } from "@/components/workspace/classified-import-modal";
import { StoreHighlightsSheet } from "@/components/admin/catalog/StoreHighlightsSheet";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

import { ModuleTourModal, type TourSlide } from "@/components/ui/module-tour-modal";
import { WorkspaceCanonicalToolbar } from "@/components/workspace/workspace-canonical-toolbar";
import { StatTile, SegmentedControl } from "@/design-system/components";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { Surface } from "@/components/ui/surface";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { EmptyState, ErrorState } from "@/components/state/states";
import { CatalogComplementsTab } from "@/components/commerce/catalog-complements-tab";
import { CatalogPortfoliosTab } from "@/components/admin/catalog/catalog-portfolios-tab";
import { SellerCommercialProfilesPanel } from "@/components/admin/catalog/seller-commercial-profiles-panel";
import { ImportCatalogModal } from "@/components/admin/catalog/import-catalog-modal";
import { listAdminProducts, listCategories, createCategory, updateCategory, deleteCategory, reorderCategories, duplicateProduct, toggleProductStatus, bulkUpdateProductStatus, updateProduct, replicateCatalogToStores } from "@/services/admin-catalog.functions";
import { listStoreUnitsOverviewFn, listLocationProductOverridesFn, upsertLocationProductOverrideFn } from "@/services/multi-store.functions";
import { normalizeStoreUnitsList } from "@/lib/multi-store-units";
import { getMyStoresList } from "@/services/store.functions";
import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";
import { getNicheCatalogContext } from "@/lib/niches/catalog-niche-context";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { AdminProductRow } from "@/types/catalog";

export const Route = createFileRoute("/workspace/catalogo/produtos/")({
 staleTime: 60_000,
 gcTime: 300_000,
 head: () => ({ meta: [{ title: "Produtos | Workspace Waesy" }] }),
 loader: async ({ context } = {} as any) => {
   try {
 const [products, store, categories, storeUnitsRaw, myStores] = await Promise.all([
 listAdminProducts(),
 ensureWorkspaceStoreSettings((context as any)?.queryClient),
 listCategories().catch(() => []),
 listStoreUnitsOverviewFn().catch(() => ({ units: [] })),
 getMyStoresList().catch(() => []),
 ]);
 return {
 products: products || [],
 store: store || null,
 categories: categories || [],
 storeUnits: normalizeStoreUnitsList(storeUnitsRaw),
 myStores: myStores || [],
 loadError: null as string | null,
 };
   } catch (err: any) {
     console.error("[loader:workspace.catalogo.produtos.index] Unhandled loader error:", err);
     return {
       products: [],
       store: null,
       categories: [],
       storeUnits: [],
       myStores: [],
       loadError: err?.message || "Não foi possível carregar os produtos do catálogo.",
     };
   }
 },
 component: AdminProductsPage,
});

function EditablePriceCell({
  productId,
  initialCents,
  onSave,
}: {
  productId: string;
  initialCents: number;
  onSave: (val: number) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [centsVal, setCentsVal] = useState<number | undefined>(initialCents);
  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    setIsSaving(true);
    const finalCents = centsVal ?? initialCents;
    if (finalCents >= 0) {
      const ok = await onSave(finalCents);
      if (ok) {
        setEditing(false);
      } else {
        setCentsVal(initialCents);
      }
    } else {
      setCentsVal(initialCents);
    }
    setIsSaving(false);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1 w-32">
        <CurrencyField
          compact
          autoFocus
          value={centsVal}
          onChange={(c) => setCentsVal(c)}
          onEnter={save}
          onBlur={save}
          disabled={isSaving}
          className="h-11 min-h-11 text-xs font-mono tabular-nums font-bold"
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setCentsVal(initialCents);
        setEditing(true);
      }}
      className="font-bold text-sm font-mono tabular-nums text-foreground cursor-text hover:bg-muted/50 p-2 rounded-lg transition-colors border border-transparent hover:border-border min-h-11 inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      title="Clique para editar com máscara"
    >
      {formatMoney(initialCents)}
    </button>
  );
}

function EditableStockCell({
  productId,
  initialStock,
  onSave,
}: {
  productId: string;
  initialStock: number;
  onSave: (val: number) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(initialStock ?? 0));
  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    setIsSaving(true);
    const qty = parseInt(val, 10);
    if (!isNaN(qty) && qty >= 0) {
      const ok = await onSave(qty);
      if (ok) {
        setEditing(false);
      } else {
        setVal(String(initialStock ?? 0));
      }
    } else {
      setVal(String(initialStock ?? 0));
    }
    setIsSaving(false);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1 w-24">
        <Input
          type="number"
          min={0}
          autoFocus
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              setVal(String(initialStock ?? 0));
              setEditing(false);
            }
          }}
          onBlur={save}
          disabled={isSaving}
          className="h-11 min-h-11 text-xs font-mono tabular-nums font-bold"
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="font-mono tabular-nums text-xs cursor-text hover:bg-muted/50 px-3 py-2 rounded-lg transition-colors border border-transparent hover:border-border inline-flex items-center gap-1 min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
      title="Clique para editar estoque"
    >
      <span className={initialStock > 0 ? "text-foreground font-semibold" : "text-destructive font-bold"}>
        {initialStock ?? 0} un
      </span>
    </button>
  );
}

const CATALOGO_TOUR_SLIDES: TourSlide[] = [
  {
    title: "Gestão Ágil de Produtos e Serviços",
    description: "Cadastre itens com fotos em alta definição, descrições ricas, categorias e visibilidade instantânea na vitrine digital e no PDV.",
    icon: Package,
    highlightBadge: "Catálogo Unificado",
    tip: "Clique diretamente no preço ou no estoque da tabela para editar o valor sem precisar abrir a página completa.",
  },
  {
    title: "Grade de Variações e Modificadores",
    description: "Configure variações de tamanho, cor, voltagem ou complementos adicionais (como bordas, adicionais de lanche ou opcionais de viagem).",
    icon: Layers,
    highlightBadge: "Matriz de Opções",
    tip: "Aba 'Complementos & Adicionais' permite reutilizar grupos em múltiplos produtos.",
  },
  {
    title: "Canais de Venda e Sincronização",
    description: "Escolha onde cada item deve ser vendido: Loja Física (PDV), Vitrine Online, Delivery ou Catálogo no WhatsApp.",
    icon: Globe,
    highlightBadge: "Omnichannel",
    tip: "Pausar um item oculta-o da vitrine imediatamente mantendo o histórico de vendas.",
  },
];

function AdminProductsPage() {
  const rawLoaderData = (Route.useLoaderData?.() as any) || {};
  const { products: initialProducts, store, categories: initialCategories = [], myStores = [], loadError } = rawLoaderData;
  const storeUnits = useMemo(
    () => normalizeStoreUnitsList(rawLoaderData.storeUnits),
    [rawLoaderData.storeUnits],
  );
  const router = useRouter();
  const semantics = getNicheSemantics(store);
  const nicheCtx = getNicheCatalogContext(store);

  const [products, setProducts] = useState<AdminProductRow[]>(Array.isArray(initialProducts) ? initialProducts : []);
  const [categories, setCategories] = useState<any[]>(Array.isArray(initialCategories) ? initialCategories : []);
  const [mainTab, setMainTab] = useState<"online_menu" | "portfolios" | "products" | "complements" | "sellers">(
    semantics.nicheId === "gastronomy" ? "online_menu" : "products",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isClassifiedImportOpen, setIsClassifiedImportOpen] = useState(false);
  const [isHighlightsOpen, setIsHighlightsOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const navigate = useNavigate();
  const { isCompact: isMobile } = useWindowSizeClass();

  // Split-View Cardápio/Catálogo Online state
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [menuUnitId, setMenuUnitId] = useState<string>("all");
  const [menuStatusFilter, setMenuStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [unitOverridesMap, setUnitOverridesMap] = useState<Record<string, { isAvailable: boolean; priceOverrideCents: number | null; unitStockQty: number | null }>>({});
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryStatus, setNewCategoryStatus] = useState<"active" | "inactive">("active");
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<any | null>(null);
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);
  const [creatingCategory, setCreatingCategory] = useState(false);

  const visibleCategories = useMemo(
    () => (categories || []).filter((c: any) => c.status !== "archived"),
    [categories],
  );

  // Modal Replicar Catálogo para Lojas
  const [replicateOpen, setReplicateOpen] = useState(false);
  const [replicateTargetIds, setReplicateTargetIds] = useState<string[]>([]);
  const [replicating, setReplicating] = useState(false);

  const siblingStores = useMemo(
    () => ((myStores || []) as any[]).filter((s) => s.id && s.id !== (store as any)?.id),
    [myStores, store],
  );

  const [unitOverridesError, setUnitOverridesError] = useState<string | null>(null);

  useEffect(() => {
    if (menuUnitId === "all") {
      setUnitOverridesMap({});
      setUnitOverridesError(null);
      return;
    }
    let cancelled = false;
    setUnitOverridesError(null);
    listLocationProductOverridesFn({ data: { locationId: menuUnitId } })
      .then((rows: any[]) => {
        if (cancelled) return;
        const next: Record<string, { isAvailable: boolean; priceOverrideCents: number | null; unitStockQty: number | null }> = {};
        for (const r of rows || []) {
          next[r.productId] = {
            isAvailable: r.isAvailable !== false,
            priceOverrideCents: r.priceOverrideCents ?? null,
            unitStockQty: r.unitStockQty ?? null,
          };
        }
        setUnitOverridesMap(next);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setUnitOverridesError(err?.message || "Falha ao carregar disponibilidade desta unidade.");
      });
    return () => {
      cancelled = true;
    };
  }, [menuUnitId]);

  const slugifyCategoryName = (name: string) =>
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `cat-${Date.now()}`;

  const openCreateCategoryModal = () => {
    setEditingCategory(null);
    setNewCategoryName("");
    setNewCategoryStatus("active");
    setNewCategoryOpen(true);
  };

  const openEditCategoryModal = (cat: any) => {
    setEditingCategory(cat);
    setNewCategoryName(cat.name || "");
    setNewCategoryStatus(cat.status === "inactive" ? "inactive" : "active");
    setNewCategoryOpen(true);
  };

  const handleSaveCategoryModal = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setCreatingCategory(true);
    try {
      const slug = slugifyCategoryName(trimmed);
      if (editingCategory?.id) {
        const updated = await updateCategory({
          data: {
            id: editingCategory.id,
            name: trimmed,
            slug,
            status: newCategoryStatus,
          },
        });
        setCategories((prev) =>
          prev.map((c: any) => (c.id === editingCategory.id ? { ...c, ...updated } : c)),
        );
        toast.success("Categoria atualizada com sucesso.");
      } else {
        const created = await createCategory({
          data: { name: trimmed, slug, status: newCategoryStatus },
        });
        setCategories((prev) => [...prev, created]);
        setSelectedCategoryId((created as any).id);
        toast.success("Categoria criada com sucesso.");
      }
      setNewCategoryName("");
      setEditingCategory(null);
      setNewCategoryOpen(false);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar categoria.");
    } finally {
      setCreatingCategory(false);
    }
  };

  const handleToggleCategoryStatusQuick = async (cat: any, nextStatus: "active" | "inactive" | "archived") => {
    const prev = categories;
    setCategories((cur) =>
      cur.map((c: any) => (c.id === cat.id ? { ...c, status: nextStatus } : c)),
    );
    if (nextStatus === "archived" && selectedCategoryId === cat.id) {
      setSelectedCategoryId("all");
    }
    try {
      await updateCategory({ data: { id: cat.id, status: nextStatus } });
      toast.success(
        nextStatus === "archived"
          ? "Categoria arquivada."
          : nextStatus === "inactive"
            ? "Categoria ocultada da vitrine."
            : "Categoria ativada na vitrine.",
      );
    } catch (err: any) {
      setCategories(prev);
      toast.error(err?.message || "Erro ao atualizar status da categoria.");
    }
  };

  const handleMoveCategoryOrder = async (catId: string, direction: "up" | "down") => {
    const idx = visibleCategories.findIndex((c: any) => c.id === catId);
    if (idx < 0) return;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= visibleCategories.length) return;
    const nextVisible = [...visibleCategories];
    const [moved] = nextVisible.splice(idx, 1);
    nextVisible.splice(swapIdx, 0, moved);
    const archived = categories.filter((c: any) => c.status === "archived");
    const prev = categories;
    setCategories([...nextVisible, ...archived]);
    try {
      await reorderCategories({ data: { orderedIds: nextVisible.map((c: any) => c.id) } });
      toast.success("Ordem das categorias atualizada.");
    } catch (err: any) {
      setCategories(prev);
      toast.error(err?.message || "Erro ao reordenar categorias.");
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deletingCategory?.id) return;
    setIsDeletingCategory(true);
    try {
      await deleteCategory({ data: { id: deletingCategory.id } });
      setCategories((prev) => prev.filter((c: any) => c.id !== deletingCategory.id));
      if (selectedCategoryId === deletingCategory.id) {
        setSelectedCategoryId("all");
      }
      toast.success(`Categoria "${deletingCategory.name}" excluída.`);
      setDeletingCategory(null);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao excluir categoria.");
    } finally {
      setIsDeletingCategory(false);
    }
  };

  const handleToggleUnitAvailability = async (product: AdminProductRow, active: boolean) => {
    if (menuUnitId === "all") {
      await handleToggleActive(product, active);
      return;
    }
    const prevOverride = unitOverridesMap[product.id];
    setUnitOverridesMap((prev) => ({
      ...prev,
      [product.id]: {
        isAvailable: active,
        priceOverrideCents: prev[product.id]?.priceOverrideCents ?? null,
        unitStockQty: prev[product.id]?.unitStockQty ?? null,
      },
    }));
    try {
      await upsertLocationProductOverrideFn({
        data: {
          locationId: menuUnitId,
          productId: product.id,
          isAvailable: active,
          priceOverrideCents: prevOverride?.priceOverrideCents ?? null,
        },
      });
      toast.success(active ? "Item disponibilizado nesta unidade." : "Item pausado nesta unidade.");
    } catch (err: any) {
      setUnitOverridesMap((prev) => ({
        ...prev,
        [product.id]: prevOverride || { isAvailable: !active, priceOverrideCents: null, unitStockQty: null },
      }));
      toast.error(err?.message || "Erro ao atualizar disponibilidade na unidade.");
    }
  };

  const handleReplicateCatalog = async () => {
    if (replicateTargetIds.length === 0) {
      toast.error("Selecione ao menos uma loja de destino.");
      return;
    }
    setReplicating(true);
    try {
      await replicateCatalogToStores({
        data: {
          target_store_ids: replicateTargetIds,
          product_ids: selectedIds.length > 0 ? selectedIds : undefined,
          replicate_categories: true,
          replicate_option_groups: true,
        },
      });
      toast.success(`Catálogo replicado com sucesso para ${replicateTargetIds.length} loja(s).`);
      setReplicateOpen(false);
      setReplicateTargetIds([]);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao replicar catálogo.");
    } finally {
      setReplicating(false);
    }
  };

  const catalogMetrics = useMemo(() => {
    const activeItems = products.filter((p: any) => p.status !== "archived");
    const publishedCount = activeItems.filter((p: any) => p.status === "published").length;
    const pausedCount = activeItems.filter((p: any) => p.status !== "published").length;
    const uncategorizedCount = activeItems.filter(
      (p: any) => !Array.isArray(p.product_categories) || p.product_categories.length === 0,
    ).length;
    const withoutPhotoCount = activeItems.filter(
      (p: any) => !Array.isArray(p.product_media) || p.product_media.length === 0,
    ).length;
    const byCategory: Record<string, number> = {};
    for (const p of activeItems as any[]) {
      if (Array.isArray(p.product_categories)) {
        for (const pc of p.product_categories) {
          if (pc?.category_id) byCategory[pc.category_id] = (byCategory[pc.category_id] || 0) + 1;
        }
      }
    }
    return {
      total: activeItems.length,
      publishedCount,
      pausedCount,
      uncategorizedCount,
      withoutPhotoCount,
      byCategory,
    };
  }, [products]);

  const hasMenuFilters =
    searchQuery.trim().length > 0 || menuStatusFilter !== "all" || selectedCategoryId !== "all";
  const isServiceHybridNiche = [
    "beauty_salon",
    "barbershop",
    "aesthetics_clinic",
    "healthcare",
    "dental",
    "services",
    "vet_petshop",
  ].includes(semantics.nicheId);

  const splitMenuItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p: any) => {
      if (p.status === "archived") return false;
      if (q && !p.title.toLowerCase().includes(q) && !p.slug.toLowerCase().includes(q)) return false;
      if (selectedCategoryId !== "all") {
        const catIds = Array.isArray(p.product_categories)
          ? p.product_categories.map((pc: any) => pc.category_id)
          : [];
        if (selectedCategoryId === "uncategorized") {
          if (catIds.length > 0) return false;
        } else if (!catIds.includes(selectedCategoryId)) {
          return false;
        }
      }
      if (menuStatusFilter !== "all") {
        const effectiveActive =
          menuUnitId === "all"
            ? p.status === "published"
            : unitOverridesMap[p.id]?.isAvailable !== false && p.status === "published";
        if (menuStatusFilter === "published" && !effectiveActive) return false;
        if (menuStatusFilter === "draft" && effectiveActive) return false;
      }
      return true;
    });
  }, [products, searchQuery, selectedCategoryId, menuStatusFilter, menuUnitId, unitOverridesMap]);

  const handleToggleActive = async (product: AdminProductRow, active: boolean) => {
    const newStatus: "published" | "draft" = active ? "published" : "draft";
    setProducts((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, status: newStatus } : p)),
    );
    try {
      await toggleProductStatus({ data: { productId: product.id, status: newStatus } });
      toast.success(
        active
          ? `${nicheCtx.entityName} ativado com sucesso!`
          : `${nicheCtx.entityName} pausado!`,
      );
    } catch {
      toast.error("Erro ao alterar status do item.");
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, status: product.status } : p)),
      );
    }
  };

  // Filter products by search & status tab
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch =
        p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.slug.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus =
        statusFilter === "active" ? p.status !== "archived" : p.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
 }, [products, searchQuery, statusFilter]);

  if (loadError) {
    return (
      <div className="py-8">
        <ErrorState
          title="Erro ao carregar produtos"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

 // Handle Select All
 const isAllSelected =
 filteredProducts.length > 0 && filteredProducts.every((p) => selectedIds.includes(p.id));

 const toggleSelectAll = () => {
 if (isAllSelected) {
 setSelectedIds([]);
 } else {
 setSelectedIds(filteredProducts.map((p) => p.id));
 }
 };

 const toggleSelectRow = (id: string) => {
 setSelectedIds((prev) =>
 prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
 );
 };

 // Action: Duplicate Single
 const handleDuplicate = async (productId: string) => {
 setIsProcessing(true);
 try {
 const res: any = await duplicateProduct({ data: { productId } });
 if (res?.id || (res?.status === "success" && res?.data)) {
 toast.success(`${nicheCtx.entityName} duplicado com sucesso em modo Rascunho!`);
 const reloaded = await listAdminProducts();
 if (reloaded) setProducts(reloaded);
 } else {
 toast.error(res?.message || `Erro ao duplicar ${nicheCtx.entityName.toLowerCase()}.`);
 }
 } catch (err: any) {
 toast.error(err?.message || `Erro ao duplicar ${nicheCtx.entityName.toLowerCase()}.`);
 } finally {
 setIsProcessing(false);
 }
 };

 // Action: Edit Price Inline
 const handleUpdatePrice = async (productId: string, price_cents: number) => {
 try {
 const res = await updateProduct({ data: { id: productId, price_cents } });
 if (res?.id) {
 setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, price_cents } : p)));
 toast.success("Preço atualizado!");
 return true;
 }
 toast.error("Erro ao atualizar preço.");
 return false;
 } catch (err: any) {
 toast.error(err?.message || "Erro ao atualizar preço.");
 return false;
 }
 };

 // Action: Edit Stock Inline
 const handleUpdateStock = async (productId: string, stock: number) => {
 try {
 const res = await updateProduct({
 data: {
 id: productId,
 variants: [
 {
 stock: stock,
 },
 ],
 },
 });
 if (res?.id) {
 setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, stock } : p)));
 toast.success("Estoque atualizado!");
 return true;
 }
 toast.error("Erro ao atualizar estoque.");
 return false;
 } catch {
 toast.error("Erro ao atualizar estoque.");
 return false;
 }
 };

 // Action: Toggle Status
 const handleToggleStatus = async (productId: string, newStatus: string) => {
 try {
 const res = await toggleProductStatus({ data: { productId, status: newStatus as "published" | "draft" | "archived" } });
 if (res?.id) {
 setProducts((prev) =>
 prev.map((p) => (p.id === productId ? { ...p, status: newStatus as any } : p)),
 );
 toast.success("Status atualizado!");
 } else {
 toast.error("Erro ao alterar status.");
 }
 } catch (err: any) {
 toast.error(err?.message || "Erro ao alterar status.");
 }
 };

 // Action: Bulk Status Update
 const handleBulkAction = async (newStatus: "published" | "draft" | "archived" | "delete") => {
 if (selectedIds.length === 0) return;
 setIsProcessing(true);
 try {
 const res = await bulkUpdateProductStatus({ data: { productIds: selectedIds, action: newStatus } });
 if (res && res.count >= 0) {
 toast.success(`Ação concluída em ${selectedIds.length} item(ns).`);
 if (newStatus === "delete") {
 setProducts((prev) => prev.filter((p) => !selectedIds.includes(p.id)));
 } else {
 setProducts((prev) =>
 prev.map((p) => (selectedIds.includes(p.id) ? { ...p, status: newStatus } : p)),
 );
 }
 setSelectedIds([]);
 } else {
 toast.error("Erro ao executar ação em lote.");
 }
 } catch (err: any) {
 toast.error(err?.message || "Erro ao executar ação em lote.");
 } finally {
 setIsProcessing(false);
 }
 };

 // Action: Export JSON
 const handleExportJSON = () => {
 const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
 JSON.stringify(filteredProducts, null, 2),
 )}`;
 const downloadAnchor = document.createElement("a");
 downloadAnchor.setAttribute("href", jsonString);
 downloadAnchor.setAttribute("download", `catalogo_${Date.now()}.json`);
 document.body.appendChild(downloadAnchor);
 downloadAnchor.click();
 downloadAnchor.remove();
 toast.success("Catálogo exportado em arquivo JSON.");
 };

  const ProductActionsMenu = ({ product }: { product: AdminProductRow }) => (
    <CrudActionsMenu
      entityName={nicheCtx.entityName}
      editUrl={`/workspace/catalogo/produtos/${product.id}`}
      viewUrl={`/produto/${product.slug}`}
      onDuplicate={() => handleDuplicate(product.id)}
      customActions={[
        {
          label: "Criar Post (Estúdio)",
          icon: Palette,
          href: `/workspace/estudio?productId=${product.id}`,
        },
      ]}
      onToggleStatus={() =>
        handleToggleStatus(
          product.id,
          product.status === "published" ? "draft" : "published"
        )
      }
      statusLabel={
        product.status === "published"
          ? "Mover para Rascunho"
          : "Publicar na Vitrine"
      }
      statusIcon={product.status === "published" ? FileText : CheckCircle2}
      onArchive={
        product.status !== "archived"
          ? () => handleToggleStatus(product.id, "archived")
          : undefined
      }
    />
  );

 return (
    <div className="space-y-6">
      {/* 5 Abas Canônicas do Catálogo Omnichannel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 flex-wrap">
        <SegmentedControl
          options={[
            {
              id: "online_menu",
              label: semantics.nicheId === "gastronomy" ? "Cardápio Online" : "Catálogo Online",
              icon: <Columns2 className="size-4" />,
            },
            {
              id: "portfolios",
              label: "Portfólios & Catálogos",
              icon: <BookOpen className="size-4" />,
            },
            { id: "products", label: "Itens & Combos", icon: <Package className="size-4" /> },
            {
              id: "complements",
              label: semantics.modifiersLabel || "Grupos de Adicionais",
              icon: <Layers className="size-4" />,
            },
            {
              id: "sellers",
              label: "Vendedores & Alçadas",
              icon: <Users className="size-4" />,
            },
          ]}
          value={mainTab}
          onChange={(val) => setMainTab(val as any)}
        />
        {siblingStores.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setReplicateOpen(true)}
            className="h-11 sm:h-9 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Store className="size-4 text-primary" />
            <span>Replicar para Lojas</span>
          </Button>
        )}
      </div>

      {mainTab === "online_menu" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-card border border-border">
              <p className="text-xs font-medium text-muted-foreground">Itens no Catálogo</p>
              <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{catalogMetrics.total}</p>
            </div>
            <div className="p-4 rounded-lg bg-card border border-border">
              <p className="text-xs font-medium text-muted-foreground">Publicados</p>
              <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{catalogMetrics.publishedCount}</p>
            </div>
            <div className="p-4 rounded-lg bg-card border border-border">
              <p className="text-xs font-medium text-muted-foreground">Pausados / Rascunho</p>
              <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{catalogMetrics.pausedCount}</p>
            </div>
            <div className="p-4 rounded-lg bg-card border border-border">
              <p className="text-xs font-medium text-muted-foreground">Sem Foto</p>
              <p className="text-lg font-black text-foreground font-mono tabular-nums mt-1">{catalogMetrics.withoutPhotoCount}</p>
            </div>
          </div>

          {unitOverridesError && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive">
              {unitOverridesError}
            </div>
          )}

          <div className="rounded-2xl bg-card border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={semantics.searchItemPlaceholder}
                aria-label="Buscar itens no catálogo"
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 pl-9 rounded-lg text-base sm:text-sm focus-visible:ring-2"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={menuStatusFilter} onValueChange={(v: any) => setMenuStatusFilter(v)}>
                <SelectTrigger className="h-11 min-h-11 sm:h-9 sm:min-h-0 w-44 rounded-lg text-xs focus-visible:ring-2">
                  <SelectValue placeholder="Status do item" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os status</SelectItem>
                  <SelectItem value="published">Disponíveis</SelectItem>
                  <SelectItem value="draft">Pausados</SelectItem>
                </SelectContent>
              </Select>
              {(storeUnits as any[]).length > 0 && (
                <Select value={menuUnitId} onValueChange={setMenuUnitId}>
                  <SelectTrigger className="h-11 min-h-11 sm:h-9 sm:min-h-0 w-52 rounded-lg text-xs focus-visible:ring-2">
                    <SelectValue placeholder="Escopo de loja" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Catálogo Global (Todas)</SelectItem>
                    {(storeUnits as any[]).map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        Unidade: {u.label || u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsImportModalOpen(true)}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Upload className="size-4" aria-hidden="true" />
                <span>Importar</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => navigate({ to: "/workspace/catalogo/produtos/novo" })}
                className="h-11 min-h-11 sm:h-9 sm:min-h-0 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{semantics.newItemAction}</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-96">
            <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-border p-3 space-y-1">
              <div className="flex items-center justify-between gap-2 px-2 py-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Categorias ({visibleCategories.length})
                </h2>
                <div className="flex items-center gap-2">
                  <Button
                    asChild
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Gerenciar todas as categorias"
                    title="Abrir gestor completo de categorias"
                    className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Link to="/workspace/catalogo/categorias">
                      <Settings2 className="size-4 text-muted-foreground" />
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    aria-label="Nova categoria"
                    title="Nova categoria"
                    onClick={openCreateCategoryModal}
                    className="size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-0 sm:min-w-0 rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Plus className="size-4" />
                  </Button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCategoryId("all")}
                className={cn(
                  "w-full flex items-center justify-between gap-2 px-3 min-h-11 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selectedCategoryId === "all"
                    ? "bg-primary/10 text-primary"
                    : "text-foreground hover:bg-muted/50",
                )}
              >
                <span className="truncate">Todos os itens</span>
                <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                  {catalogMetrics.total}
                </span>
              </button>
              {visibleCategories.map((cat: any, idx: number) => {
                const count = catalogMetrics.byCategory[cat.id] || 0;
                const isInactive = cat.status === "inactive";
                return (
                  <div
                    key={cat.id}
                    className={cn(
                      "group flex items-center gap-1 rounded-xl transition-colors",
                      selectedCategoryId === cat.id
                        ? "bg-primary/10 text-primary"
                        : "text-foreground hover:bg-muted/50",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2 pl-3 pr-1 min-h-11 text-left text-xs font-semibold cursor-pointer rounded-l-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className={cn("truncate", isInactive && "opacity-60")}>
                        {cat.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {isInactive && (
                          <Badge variant="secondary" className="text-2xs px-2 py-0 h-5">
                            Oculta
                          </Badge>
                        )}
                        <span className="font-mono tabular-nums text-muted-foreground">
                          {count}
                        </span>
                      </div>
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Ações da categoria ${cat.name}`}
                          className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 mr-1 rounded-lg shrink-0 text-muted-foreground hover:text-foreground cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <MoreVertical className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48 rounded-xl">
                        <DropdownMenuLabel className="text-xs truncate">
                          {cat.name}
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => openEditCategoryModal(cat)}
                          className="text-xs gap-2 cursor-pointer"
                        >
                          <Edit3 className="size-3.5" />
                          <span>Renomear / Editar</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild className="text-xs gap-2 cursor-pointer">
                          <Link to={`/workspace/catalogo/categorias/${cat.id}` as any}>
                            <Settings2 className="size-3.5" />
                            <span>Edição completa</span>
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={idx === 0}
                          onClick={() => handleMoveCategoryOrder(cat.id, "up")}
                          className="text-xs gap-2 cursor-pointer"
                        >
                          <ArrowUp className="size-3.5" />
                          <span>Mover para cima</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={idx === visibleCategories.length - 1}
                          onClick={() => handleMoveCategoryOrder(cat.id, "down")}
                          className="text-xs gap-2 cursor-pointer"
                        >
                          <ArrowDown className="size-3.5" />
                          <span>Mover para baixo</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() =>
                            handleToggleCategoryStatusQuick(
                              cat,
                              isInactive ? "active" : "inactive",
                            )
                          }
                          className="text-xs gap-2 cursor-pointer"
                        >
                          {isInactive ? (
                            <Eye className="size-3.5" />
                          ) : (
                            <EyeOff className="size-3.5" />
                          )}
                          <span>{isInactive ? "Ativar na vitrine" : "Ocultar da vitrine"}</span>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => handleToggleCategoryStatusQuick(cat, "archived")}
                          className="text-xs gap-2 cursor-pointer"
                        >
                          <Archive className="size-3.5" />
                          <span>Arquivar</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setDeletingCategory({ ...cat, count })}
                          className="text-xs gap-2 text-destructive focus:text-destructive cursor-pointer"
                        >
                          <Trash2 className="size-3.5" />
                          <span>Excluir</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => setSelectedCategoryId("uncategorized")}
                className={cn(
                  "w-full flex items-center justify-between gap-2 px-3 min-h-11 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selectedCategoryId === "uncategorized"
                    ? "bg-primary/10 text-primary"
                    : "text-foreground hover:bg-muted/50",
                )}
              >
                <span className="truncate">Sem categoria</span>
                <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                  {catalogMetrics.uncategorizedCount}
                </span>
              </button>
              <div className="pt-2 px-1">
                <Link
                  to="/workspace/catalogo/categorias"
                  className="w-full min-h-11 px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Settings2 className="size-3.5" />
                  <span>Gerenciar categorias</span>
                </Link>
              </div>
            </aside>

            <div className="lg:col-span-8 divide-y divide-border/40">
              {splitMenuItems.length === 0 ? (
                <div className="p-10 text-center space-y-4">
                  <Package className="size-8 mx-auto text-muted-foreground opacity-50" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-foreground">
                      {hasMenuFilters ? "Nenhum item encontrado para os filtros" : semantics.emptyCatalogText}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {hasMenuFilters
                        ? "Limpe os filtros ou cadastre um novo item nesta categoria."
                        : `Cadastre ${semantics.itemPlural.toLowerCase()} para organizar e publicar nos seus canais de venda.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      type="button"
                      onClick={() => navigate({ to: "/workspace/catalogo/produtos/novo" })}
                      className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 focus-visible:ring-2"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      {semantics.newItemAction}
                    </Button>
                    {hasMenuFilters ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setSearchQuery("");
                          setMenuStatusFilter("all");
                          setSelectedCategoryId("all");
                        }}
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold focus-visible:ring-2"
                      >
                        Limpar Filtros
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsImportModalOpen(true)}
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                      >
                        <Upload className="size-4" aria-hidden="true" />
                        Importar Planilha
                      </Button>
                    )}
                    {isServiceHybridNiche && (
                      <Button asChild variant="outline" className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold focus-visible:ring-2">
                        <Link to="/workspace/agenda/servicos">Gerenciar Serviços Agendáveis</Link>
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                splitMenuItems.map((product: any) => {
                  const sortedMedia = Array.isArray(product.product_media)
                    ? [...product.product_media].sort(
                        (a: any, b: any) => Number(a?.sort_order ?? 0) - Number(b?.sort_order ?? 0),
                      )
                    : [];
                  const cover = sortedMedia[0]?.url;
                  const ov = unitOverridesMap[product.id];
                  const isAvailableHere =
                    menuUnitId === "all"
                      ? product.status === "published"
                      : ov
                        ? ov.isAvailable && product.status === "published"
                        : product.status === "published";
                  const displayPrice =
                    menuUnitId !== "all" && ov?.priceOverrideCents != null
                      ? ov.priceOverrideCents
                      : product.price_cents;

                  return (
                    <div
                      key={product.id}
                      className="p-4 flex items-center justify-between gap-4 hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {cover ? (
                          <img
                            src={cover}
                            alt=""
                            className="size-12 rounded-xl object-cover shrink-0 bg-muted"
                          />
                        ) : (
                          <div className="size-12 rounded-xl bg-muted flex items-center justify-center shrink-0">
                            <Package className="size-5 text-muted-foreground" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <Link
                            to="/workspace/catalogo/produtos/$id"
                            params={{ id: product.id }}
                            className="text-sm font-bold text-foreground hover:underline block truncate"
                          >
                            {product.title}
                          </Link>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground font-mono tabular-nums">
                            <span className="font-bold text-foreground">
                              {formatMoney(displayPrice || 0)}
                            </span>
                            {menuUnitId !== "all" && ov?.unitStockQty != null && (
                              <span>• Saldo unidade: {ov.unitStockQty}</span>
                            )}
                            {menuUnitId === "all" && (
                              <span>• Estoque: {(product as any).stock ?? 0}</span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer min-h-11">
                          <Switch
                            checked={isAvailableHere}
                            onCheckedChange={(c) => handleToggleUnitAvailability(product, c)}
                            aria-label={`Disponibilidade de ${product.title}`}
                          />
                          <span className={isAvailableHere ? "text-success-strong" : "text-muted-foreground"}>
                            {isAvailableHere ? "Ativo" : "Pausado"}
                          </span>
                        </label>
                        <ProductActionsMenu product={product} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          </div>
        </div>
      ) : null}

      {mainTab === "products" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatTile
            label="Total no Catálogo"
            value={products.length}
            sublabel="Itens cadastrados"
            trend="neutral"
          />
          <StatTile
            label="Itens Publicados"
            value={products.filter((p) => p.status === "published").length}
            sublabel="Visíveis na vitrine e PDV"
            trend="up"
            trendValue="Ativos"
          />
          <StatTile
            label="Rascunhos"
            value={products.filter((p) => p.status === "draft").length}
            sublabel="Em edição / não listados"
            trend="neutral"
          />
          <StatTile
            label="Estoque Baixo"
            value={products.filter((p) => ((p as any).stock ?? 0) <= 5 && p.status !== "archived").length}
            sublabel="Abaixo de 5 unidades"
            trend={products.filter((p) => ((p as any).stock ?? 0) <= 5 && p.status !== "archived").length > 0 ? "down" : "neutral"}
            trendValue={products.filter((p) => ((p as any).stock ?? 0) <= 5 && p.status !== "archived").length > 0 ? "Repor" : "OK"}
          />
        </div>
      )}

      {mainTab === "portfolios" ? (
        <CatalogPortfoliosTab />
      ) : mainTab === "sellers" ? (
        <SellerCommercialProfilesPanel />
      ) : mainTab === "complements" ? (
        <CatalogComplementsTab store={store} />
      ) : mainTab === "products" ? (
        <>
          {/* ── TOOLBAR CANÔNICA SOBERANA Waesy ── */}
          <WorkspaceCanonicalToolbar
            tabs={[
              { id: "active", label: "Ativos", count: products.filter((p) => p.status !== "archived").length },
              { id: "published", label: "Publicados", count: products.filter((p) => p.status === "published").length },
              { id: "draft", label: "Rascunhos", count: products.filter((p) => p.status === "draft").length },
              { id: "archived", label: "Arquivados", count: products.filter((p) => p.status === "archived").length },
            ]}
            activeTab={statusFilter}
            onTabChange={setStatusFilter}
            searchPlaceholder={semantics.searchItemPlaceholder}
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            secondaryActions={[
              {
                label: "Destaques da Vitrine",
                icon: Star,
                onClick: () => setIsHighlightsOpen(true),
              },
              {
                label: "Importar do Classificados",
                icon: ArrowUpRight,
                onClick: () => setIsClassifiedImportOpen(true), /* focus-visible: */
              },
              {
                label: semantics.nicheId === "gastronomy" ? "Importar Cardápio" : "Importar por Link",
                icon: Globe,
                onClick: () => setIsImportModalOpen(true),
              },
              {
                label: "Exportar",
                icon: Download,
                onClick: handleExportJSON,
              },
            ]}
            primaryAction={{
              label: semantics.newItemAction,
              icon: Plus,
              onClick: () => navigate({ to: "/workspace/catalogo/produtos/novo" }),
            }}
            viewSwitcher={
              <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg">
                <Button
                  size="sm"
                  variant={viewMode === "table" ? "default" : "ghost"}
                  onClick={() => setViewMode("table")}
                  className="h-11 min-h-11 sm:h-9 px-3 rounded-md text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  title="Visualização em Tabela"
                >
                  <List className="size-3.5" />
                  <span className="hidden sm:inline">Tabela</span>
                </Button>
                <Button
                  size="sm"
                  variant={viewMode === "cards" ? "default" : "ghost"}
                  onClick={() => setViewMode("cards")}
                  className="h-11 min-h-11 sm:h-9 px-3 rounded-md text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  title="Visualização em Grade de Cards"
                >
                  <LayoutGrid className="size-3.5" />
                  <span className="hidden sm:inline">Grade</span>
                </Button>
              </div>
            }
          />

          {/* Modal de Importação de Classificados — F05 */}
          {store?.id && (
            <ClassifiedImportModal
              open={isClassifiedImportOpen}
              onOpenChange={setIsClassifiedImportOpen}
              storeId={store.id}
              onProductCreated={async () => {
                try {
                  const reloaded = await listAdminProducts();
                  if (reloaded) setProducts(reloaded);
                } catch (err: any) {
                  toast.error(err?.message || "Erro ao recarregar produtos.");
                }
              }}
            />
          )}

 {/* Barra Flutuante de Ações em Lote */}
 {selectedIds.length > 0 && (
 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-3 border border-primary/30 bg-primary/10 dark:bg-primary/20 rounded-lg animate-in fade-in-50 gap-3">
 <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
 <Badge variant="default" className="font-bold">
 {selectedIds.length}
 </Badge>
 <span>{semantics.itemSingular.toLowerCase()}(s) selecionado(s)</span>
 </div>
 <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
 <Button
 variant="outline"
 size="sm"
 className="text-xs h-11 min-h-11 px-4 flex-1 sm:flex-none justify-center focus-visible:ring-2 focus-visible:ring-ring"
 disabled={isProcessing}
 onClick={() => handleBulkAction("published")}
 >
 <CheckCircle2 className="size-3.5 mr-1 text-success shrink-0" />
 Publicar
 </Button>
 <Button
 variant="outline"
 size="sm"
 className="text-xs h-11 min-h-11 px-4 flex-1 sm:flex-none justify-center focus-visible:ring-2 focus-visible:ring-ring"
 disabled={isProcessing}
 onClick={() => handleBulkAction("draft")}
 >
 <FileText className="size-3.5 mr-1 text-warning shrink-0" />
 Rascunho
 </Button>
 <Button
 variant="outline"
 size="sm"
 className="text-xs h-11 min-h-11 px-4 flex-1 sm:flex-none justify-center focus-visible:ring-2 focus-visible:ring-ring"
 disabled={isProcessing}
 onClick={() => handleBulkAction("archived")}
 >
 <Archive className="size-3.5 mr-1 text-muted-foreground shrink-0" />
 Arquivar
 </Button>
 <Button
 variant="destructive"
 size="sm"
 className="text-xs h-11 min-h-11 px-4 flex-1 sm:flex-none justify-center focus-visible:ring-2 focus-visible:ring-ring"
 disabled={isProcessing}
 onClick={() => handleBulkAction("delete")}
 >
 <Trash2 className="size-3.5 mr-1 shrink-0" />
 Excluir
 </Button>
 </div>
 </div>
 )}

 {/* Tabela de Produtos */}
 {filteredProducts.length === 0 ? (
 <div className="py-12 text-center rounded-lg border-0 bg-card space-y-4">
 <div className="size-12 rounded-lg bg-muted flex items-center justify-center mx-auto text-muted-foreground">
 <Package className="size-6" />
 </div>
 <div className="space-y-1">
 <h3 className="text-base font-bold text-foreground">
 {statusFilter === "active"
 ? semantics.emptyCatalogText
 : `Nenhum ${semantics.itemSingular.toLowerCase()} com este filtro`}
 </h3>
 <p className="text-xs text-muted-foreground max-w-sm mx-auto">
 Cadastre seus itens para exibi-los automaticamente nos canais de venda e vitrines.
 </p>
 </div>
 {statusFilter === "active" && (
 <Button
 asChild
 className="h-11 px-6 rounded-lg font-bold text-sm gap-2 bg-primary text-primary-foreground cursor-pointer shadow-xs"
 >
 <Link to="/workspace/catalogo/produtos/novo">
 <Plus className="size-4" />
 <span>{semantics.newItemAction}</span>
 </Link>
 </Button>
 )}
 </div>
 ) : viewMode === "cards" || isMobile ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {/* VISÃO EM GRADE DE CARDS (Zero-Aperto & Tipografia Ampla) */}
 {filteredProducts.map((product) => {
 const cover = product.product_media?.[0]?.url;
 const isSelected = selectedIds.includes(product.id);
 const typeName = product.product_types?.name || "Padrão";

 return (
 <div
 key={product.id}
 className={`p-4 rounded-lg bg-card border border-border/50 shadow-2xs space-y-3 transition-colors duration-200 ${
 isSelected ? "ring-2 ring-primary/40 bg-primary/5" : ""
 }`}
 >
 <div className="flex items-start gap-3">
 <div className="pt-1 shrink-0">
 <Checkbox
 checked={isSelected}
 onCheckedChange={() => toggleSelectRow(product.id)}
 aria-label={`Selecionar ${product.title}`}
 className="size-5 rounded-md"
 />
 </div>

 {cover ? (
 <img
 src={cover}
 alt=""
 className="size-16 object-cover rounded-lg shrink-0 border border-border/40"
 />
 ) : (
 <div className="size-16 bg-muted/60 border border-border/40 rounded-lg flex items-center justify-center shrink-0">
 <Package className="size-7 text-muted-foreground" aria-hidden />
 </div>
 )}

 <div className="min-w-0 flex-1 flex flex-col">
 <div className="flex items-start justify-between gap-2">
 <Link
 to="/workspace/catalogo/produtos/$id"
 params={{ id: product.id }}
 className="font-bold text-base text-foreground leading-snug break-words text-wrap leading-tight whitespace-normal block"
 >
 {product.title}
 </Link>
 <ProductActionsMenu product={product} />
 </div>

 <div className="flex items-center flex-wrap gap-2 mt-1">
 <Badge
 variant={
 product.status === "published"
 ? "default"
 : product.status === "archived"
 ? "outline"
 : "secondary"
 }
 className="text-xs px-2 py-1 rounded-full font-semibold"
 >
 {product.status === "published"
 ? "Publicado"
 : product.status === "archived"
 ? "Arquivado"
 : "Rascunho"}
 </Badge>
 <span className="text-xs text-muted-foreground font-medium">
 {typeName}
 </span>
 </div>
 </div>
 </div>

 {/* Preço e Estoque em Destaque com Edição Direta */}
 <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-2">
 <div className="flex items-baseline gap-2">
 <EditablePriceCell
 productId={product.id}
 initialCents={product.price_cents}
 onSave={(cents) => handleUpdatePrice(product.id, cents)}
 />
 {product.compare_at_cents ? (
 <span className="text-xs text-muted-foreground line-through font-mono tabular-nums">
 {formatMoney(product.compare_at_cents)}
 </span>
 ) : null}
 </div>

 <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/40 px-3 py-2 rounded-lg border border-border/40">
 <span className="font-medium">Estoque:</span>
 <EditableStockCell
 productId={product.id}
 initialStock={(product as any).stock ?? 0}
 onSave={(stock) => handleUpdateStock(product.id, stock)}
 />
 </div>
 </div>
 </div>
 );
 })}
 </div>
              ) : (
                <div className="flex flex-col rounded-xl overflow-hidden bg-card border border-border/70 shadow-2xs flex-1 min-h-0">
                  {/* VISÃO DESKTOP: DataGrid / Tabela de Alta Densidade */}
            <div className="overflow-x-auto scroll-area-carousel overflow-y-auto native-scroll flex-1 flex-1 min-h-0">
 <Table>
 <TableHeader>
 <TableRow className="bg-muted/30">
 <TableHead className="w-12 text-center">
 <Checkbox
 checked={isAllSelected}
 onCheckedChange={toggleSelectAll}
 aria-label="Selecionar todos os produtos"
 />
 </TableHead>
 <TableHead>Produto</TableHead>
 <TableHead>Status</TableHead>
 <TableHead>Tipo</TableHead>
 <TableHead>Preço de Venda</TableHead>
 <TableHead>Estoque</TableHead>
 <TableHead className="text-right">Ações</TableHead>
 </TableRow>
 </TableHeader>
 <TableBody>
 {filteredProducts.map((product) => {
 const cover = product.product_media?.[0]?.url;
 const isSelected = selectedIds.includes(product.id);
 const typeName = product.product_types?.name || "Padrão";

 return (
 <TableRow
 key={product.id}
 className={`transition-colors ${isSelected ? "bg-primary/5" : "hover:bg-muted/30"}`}
 >
 <TableCell className="text-center">
 <Checkbox
 checked={isSelected}
 onCheckedChange={() => toggleSelectRow(product.id)}
 aria-label={`Selecionar ${product.title}`}
 />
 </TableCell>

 <TableCell>
 <div className="flex items-center gap-3">
 {cover ? (
 <img
 src={cover}
 alt=""
 className="size-11 object-cover rounded shrink-0"
 />
 ) : (
 <div className="size-11 bg-muted rounded flex items-center justify-center shrink-0">
 <Package className="size-5 text-muted-foreground" aria-hidden />
 </div>
 )}
 <div className="min-w-0 flex-1">
 <Link
 to="/workspace/catalogo/produtos/$id"
 params={{ id: product.id }}
 className="font-semibold text-sm text-foreground hover:underline break-words text-wrap leading-tight whitespace-normal block"
 >
 {product.title}
 </Link>
 <span className="text-xs text-muted-foreground font-mono">
 /{product.slug}
 </span>
 </div>
 </div>
 </TableCell>

 <TableCell>
 <div className="flex items-center gap-2">
 <Switch
 checked={product.status === "published"}
 onCheckedChange={(c) => handleToggleActive(product, c)}
 className="cursor-pointer"
 aria-label={`Alternar status de ${product.title}`}
 />
 <Badge
 variant={
 product.status === "published"
 ? "default"
 : product.status === "archived"
 ? "outline"
 : "secondary"
 }
 className="text-xs font-bold"
 >
 {product.status === "published"
 ? "Ativo"
 : product.status === "archived"
 ? "Arquivado"
 : "Pausado"}
 </Badge>
 </div>
 </TableCell>

 <TableCell className="text-xs text-muted-foreground">
 <div className="flex flex-col">
 <span className="font-medium text-foreground">{typeName}</span>
 {product.brand && <span className="text-xs">{product.brand}</span>}
 </div>
 </TableCell>

 <TableCell>
 <div className="flex flex-col">
 <EditablePriceCell
 productId={product.id}
 initialCents={product.price_cents}
 onSave={(cents) => handleUpdatePrice(product.id, cents)}
 />
 {product.compare_at_cents ? (
 <span className="text-xs text-muted-foreground line-through">
 {formatMoney(product.compare_at_cents)}
 </span>
 ) : null}
 </div>
 </TableCell>

 <TableCell>
 <EditableStockCell
 productId={product.id}
 initialStock={(product as any).stock ?? 0}
 onSave={(stock) => handleUpdateStock(product.id, stock)}
 />
 </TableCell>

 <TableCell className="text-right">
 <ProductActionsMenu product={product} />
 </TableCell>
 </TableRow>
 );
 })}
 </TableBody>
 </Table>
                </div>
              </div>
            )}
 </>
 ) : null}

      {/* Modal Criar / Renomear Categoria Rápida (Catálogo Online) */}
      <Dialog
        open={newCategoryOpen}
        onOpenChange={(open) => {
          setNewCategoryOpen(open);
          if (!open) {
            setEditingCategory(null);
            setNewCategoryName("");
          }
        }}
      >
        <DialogContent className="max-w-sm pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {editingCategory ? "Editar Categoria" : "Nova Categoria"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="quick-cat-name" className="text-xs font-semibold">
                Nome da categoria
              </Label>
              <Input
                id="quick-cat-name"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newCategoryName.trim()) {
                    e.preventDefault();
                    handleSaveCategoryModal();
                  }
                }}
                placeholder={nicheCtx.categoryPlaceholder || "Ex: Pacotes Nacionais, Cruzeiros..."}
                className="h-11 rounded-xl text-xs"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="quick-cat-status" className="text-xs font-semibold">
                Visibilidade na vitrine
              </Label>
              <Select
                value={newCategoryStatus}
                onValueChange={(v) => setNewCategoryStatus(v as "active" | "inactive")}
              >
                <SelectTrigger id="quick-cat-status" className="h-11 rounded-xl text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Ativa na vitrine</SelectItem>
                  <SelectItem value="inactive">Oculta (rascunho)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setNewCategoryOpen(false);
                setEditingCategory(null);
              }}
              className="h-11 min-h-11 px-4 rounded-xl text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={creatingCategory || !newCategoryName.trim()}
              onClick={handleSaveCategoryModal}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              {creatingCategory
                ? "Salvando..."
                : editingCategory
                  ? "Salvar Alterações"
                  : "Criar Categoria"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Confirmar Exclusão de Categoria */}
      <Dialog
        open={!!deletingCategory}
        onOpenChange={(open) => {
          if (!open) setDeletingCategory(null);
        }}
      >
        <DialogContent className="max-w-sm pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Excluir categoria?
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2 text-xs text-muted-foreground">
            <p>
              A categoria <strong className="text-foreground">{deletingCategory?.name}</strong> será excluída permanentemente.
            </p>
            {(deletingCategory?.count ?? 0) > 0 ? (
              <p>
                Os <strong className="text-foreground">{deletingCategory?.count}</strong> item(ns) vinculados não serão apagados — ficarão em <strong className="text-foreground">Sem categoria</strong>.
              </p>
            ) : (
              <p>Nenhum item está vinculado a esta categoria.</p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeletingCategory}
              onClick={() => setDeletingCategory(null)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeletingCategory}
              onClick={handleConfirmDeleteCategory}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              {isDeletingCategory ? "Excluindo..." : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Replicação Multi-Loja */}
      <Dialog open={replicateOpen} onOpenChange={setReplicateOpen}>
        <DialogContent className="max-w-md pt-safe-modal rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Replicar Catálogo para Lojas</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">
              {selectedIds.length > 0
                ? `Serão replicados ${selectedIds.length} item(ns) selecionado(s), suas categorias, variantes e grupos de adicionais.`
                : "Será replicado todo o catálogo ativo desta loja (categorias, variantes, mídias e grupos de adicionais)."}
            </p>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {siblingStores.map((st: any) => {
                const checked = replicateTargetIds.includes(st.id);
                return (
                  <label
                    key={st.id}
                    className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 cursor-pointer min-h-11"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(c) =>
                        setReplicateTargetIds((prev) =>
                          c ? [...prev, st.id] : prev.filter((id) => id !== st.id),
                        )
                      }
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{st.name}</p>
                      <p className="text-2xs text-muted-foreground truncate">/{st.slug}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReplicateOpen(false)}
              className="h-11 min-h-11 px-4 rounded-xl text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={replicating || replicateTargetIds.length === 0}
              onClick={handleReplicateCatalog}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold"
            >
              {replicating ? "Replicando..." : `Replicar para ${replicateTargetIds.length} loja(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

 {/* ── MODAL DE IMPORTAÇÃO DE CARDÁPIO / CATÁLOGO (iFood & IA) ── */}
 <ImportCatalogModal
 open={isImportModalOpen}
 onOpenChange={setIsImportModalOpen}
 onSuccess={async () => {
 const fresh = await listAdminProducts();
 if (fresh) setProducts(fresh);
 }}
 />
 
      {/* ── ONBOARDING GUIADO DO CATÁLOGO ── */}
      <ModuleTourModal
        moduleId="catalogo"
        moduleName="Catálogo & Produtos"
        slides={CATALOGO_TOUR_SLIDES}
        isOpen={isTourOpen}
        onOpenChange={setIsTourOpen}
      />

      {/* REG-27: Destaques Rápidos da Vitrine */}
      <StoreHighlightsSheet
        open={isHighlightsOpen}
        onOpenChange={setIsHighlightsOpen}
        allProducts={products}
      />
    </div>
 );
}
