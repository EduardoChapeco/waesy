import { CrudActionsMenu } from "@/components/ui/crud-actions-menu";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useWindowSizeClass } from "@/hooks/use-mobile";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { Plus, Search, MoreVertical, Copy, Eye, Edit3, Archive, CheckCircle2, FileText, Trash2, Download, Package, Filter, Layers, Palette, Globe, ArrowUpRight, List, LayoutGrid, Star } from "lucide-react";
import { ClassifiedImportModal } from "@/components/workspace/classified-import-modal";
import { StoreHighlightsSheet } from "@/components/admin/catalog/StoreHighlightsSheet";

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
import { ImportCatalogModal } from "@/components/admin/catalog/import-catalog-modal";
import { listAdminProducts, duplicateProduct, toggleProductStatus, bulkUpdateProductStatus, updateProduct } from "@/services/admin-catalog.functions";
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
 const [products, store] = await Promise.all([
 listAdminProducts(),
 ensureWorkspaceStoreSettings((context as any)?.queryClient),
 ]);
 return {
 products: products || [],
 store: store || null,
 loadError: null as string | null,
 };
   } catch (err: any) {
     console.error("[loader:workspace.catalogo.produtos.index] Unhandled loader error:", err);
     return {
       products: [],
       store: null,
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
  const { products: initialProducts, store, loadError } = ((Route.useLoaderData?.() as any) || {});
  const router = useRouter();
  const semantics = getNicheSemantics(store);
  const nicheCtx = getNicheCatalogContext(store);

  const [products, setProducts] = useState<AdminProductRow[]>(Array.isArray(initialProducts) ? initialProducts : []);
  const [mainTab, setMainTab] = useState<"products" | "complements">("products");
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
      {/* Abas Principais do Catálogo via SegmentedControl */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <SegmentedControl
          options={[
            { id: "products", label: semantics.catalogTitle, icon: <Package className="size-4" /> },
            { id: "complements", label: semantics.modifiersLabel || "Complementos & Adicionais", icon: <Layers className="size-4" /> },
          ]}
          value={mainTab}
          onChange={(val) => setMainTab(val as any)}
        />
      </div>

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

      {mainTab === "complements" ? (
        <CatalogComplementsTab store={store} />
      ) : (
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
 )}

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
