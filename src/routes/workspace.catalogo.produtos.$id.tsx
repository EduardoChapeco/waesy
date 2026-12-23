import { useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { ErrorState } from "@/components/state/states";
import {
  Eye,
  Star,
  Plane,
  Box,
  Utensils,
  ImagePlus,
  LayoutList,
  SlidersHorizontal,
  Boxes,
  Zap,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { MasterCatalogSearchDialog } from "@/components/admin/catalog/master-catalog-search-dialog";
import { TravelPackageForm } from "@/components/commerce/travel/travel-package-form";
import { ProductEditorLayout } from "@/components/admin/product-editor/product-editor-layout";
import { ProductModifiersCard } from "@/components/admin/catalog/product-modifiers-card";
import { ProductDistributionPanel } from "@/components/admin/catalog/product-distribution-panel";
import { Globe } from "lucide-react";
import { ProductUpsellCard } from "@/components/admin/catalog/product-upsell-card";
import { ProductBomCard } from "@/components/admin/catalog/product-bom-card";
import { ProductFoodSpecsCard } from "@/components/admin/catalog/product-food-specs-card";
import { ProductFiscalTab } from "@/components/admin/catalog/product-editor/product-fiscal-tab";
import { ProductEditorStickyBar } from "@/components/admin/product-editor/product-editor-sticky-bar";
import { PageHeader } from "@/components/commerce/page-header";
import { Button } from "@/components/ui/button";
import {
  ProductEditGeneralForm,
  ProductEditMediaManager,
  ProductEditVariantsManager,
  ProductPreviewPane,
  ProductSpecsTab,
  useProductEdit,
} from "@/components/admin/catalog/product-editor";
import {
  getProductById,
  listCategories,
  listProductTypes,
  listOptionGroups,
  listStoreBrands,
} from "@/services/admin-catalog.functions";
import { getStoreSettings } from "@/services/store.functions";
import { getNicheCatalogContext } from "@/lib/niches/catalog-niche-context";
import { getNicheSemantics } from "@/lib/niches/niche-semantics";

export const Route = createFileRoute("/workspace/catalogo/produtos/$id")({
  head: () => ({ meta: [{ title: "Editor Avançado de Produto | Workspace Waesy" }] }),
  loader: async ({ params }) => {
    try {
      const [product, catsRes, typesRes, groupsRes, storeRes, brandsRes] = await Promise.all([
        getProductById({ data: { id: params.id } }),
        listCategories(),
        listProductTypes(),
        listOptionGroups(),
        getStoreSettings(),
        listStoreBrands(),
      ]);
      return {
        product: product || null,
        categories: catsRes || [],
        productTypes: typesRes || [],
        optionGroupsList: groupsRes || [],
        store: storeRes,
        brands: brandsRes || [],
        loadError: null as string | null,
      };
    } catch (err: any) {
      return {
        product: null,
        categories: [],
        productTypes: [],
        optionGroupsList: [],
        store: null,
        brands: [],
        loadError: err?.message || "Não foi possível carregar os dados do produto.",
      };
    }
  },
  component: EditProductPage,
});

function EditProductPage() {
  const { product, categories, productTypes, optionGroupsList, store, brands = [], loadError } = ((Route.useLoaderData?.() as any) || {});
  const router = useRouter();
  const [travelSectionTab, setTravelSectionTab] = useState<
    "roteiro" | "hospedagem" | "transporte" | "tarifas" | "inclusoes" | "reserva" | "pagina_web"
  >("roteiro");
  const semantics = getNicheSemantics(store);
  const nicheCtx = getNicheCatalogContext(store);

  const edit = useProductEdit(product, store, nicheCtx, semantics, optionGroupsList);

  if (loadError) {
    return (
      <div className="py-8">
        <ErrorState
          title="Erro ao carregar produto"
          description={loadError}
          onRetry={() => router.invalidate()}
        />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="w-full px-4 space-y-6 pb-20 animate-in fade-in duration-200">
        <div className="flex items-center gap-3">
          <NativeBackButton fallbackHref="/workspace/catalogo/produtos" />
        </div>
        <div className="p-12 text-center rounded-2xl bg-card border border-border">
          <h2 className="text-base font-semibold text-foreground">{nicheCtx.entityName} não encontrado</h2>
          <p className="text-xs text-muted-foreground mt-1">
            O {nicheCtx.entityName.toLowerCase()} solicitado não existe ou foi removido do catálogo.
          </p>
          <Button asChild className="mt-4 rounded-lg text-xs font-semibold bg-primary text-primary-foreground h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring" size="sm">
            <Link to="/workspace/catalogo/produtos">Ir para Lista de {nicheCtx.entityNamePlural}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-0 sm:space-y-6">
      <div className="px-4 sm:px-0 pt-4 sm:pt-0">
        <PageHeader
          eyebrow={`Catálogo / ${nicheCtx.entityName}`}
          title={edit.liveTitle || `Editar ${nicheCtx.entityName}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {!edit.isTravelPackageMode && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => edit.setIsMasterCatalogOpen(true)}
                  className="rounded-lg text-xs font-semibold gap-2 border-primary/30 text-primary hover:bg-primary/5 cursor-pointer h-11 min-h-11 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Star className="size-4" />
                  <span>Sincronizar Catálogo Central</span>
                </Button>
              )}
              <NativeBackButton fallbackHref="/workspace/catalogo/produtos" />
              <Button variant="outline" asChild size="sm" className="h-11 min-h-11 rounded-lg focus-visible:ring-2 focus-visible:ring-ring">
                <Link to="/produto/$slug" params={{ slug: product.slug }} target="_blank">
                  <Eye className="mr-2 size-4" />
                  Ver na Vitrine
                </Link>
              </Button>
            </div>
          }
        />

        <ProductEditorLayout
          preview={
            <ProductPreviewPane
              isTravelPackageMode={edit.isTravelPackageMode}
              isGroceryMode={edit.isGroceryMode}
              travelData={edit.travelData}
              formValues={{
                title: edit.liveTitle,
                description: edit.liveDescription,
                price_cents: edit.livePriceCents,
                compare_at_cents: edit.liveCompareCents,
                brand: edit.liveBrand,
                selling_unit: product?.selling_unit || "un",
                status: edit.liveStatus,
              }}

              images={edit.mediaUrls}
              variants={edit.variants}

              activePreviewImage={edit.activePreviewImage}
              setActivePreviewImage={edit.setActivePreviewImage}
              store={store}
            />
          }
          sections={[
            ...(edit.isTourismStore
              ? [{ id: "turismo", label: "Roteiro", icon: <Plane className="size-4" /> }]
              : []),
            { id: "geral", label: "Básico", icon: <Box className="size-4" /> },
            ...(!edit.isTravelPackageMode
              ? [{ id: "especificacoes-nicho", label: "Especificações", icon: <Boxes className="size-4" /> }]
              : []),
            ...(nicheCtx.isFoodBusiness
              ? [{ id: "especificacoes", label: "Cardápio", icon: <Utensils className="size-4" /> }]
              : []),
            { id: "midias", label: "Fotos", icon: <ImagePlus className="size-4" /> },
            { id: "variantes", label: nicheCtx.variationsSectionTitle, icon: <LayoutList className="size-4" /> },
            { id: "opcoes", label: "Adicionais", icon: <SlidersHorizontal className="size-4" /> },
            { id: "distribuicao", label: "Canais & Pagto", icon: <Globe className="size-4" /> },
            { id: "ofertas", label: "Ofertas", icon: <Zap className="size-4" /> },
            ...(nicheCtx.isFoodBusiness ? [{ id: "ficha-tecnica", label: "Insumos", icon: <Boxes className="size-4" /> }] : []),
            { id: "fiscal", label: "Fiscal", icon: <ShieldCheck className="size-4" /> },
          ]}
        >
          {edit.isTourismStore && (
            <div className="p-4 rounded-lg bg-card border border-border flex items-center justify-between gap-3 mb-6">
              <div className="flex items-center gap-3">
                <div className="size-8 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Plane className="size-4" />
                </div>
                <div>
                  <span className="text-xs font-bold text-foreground">Modo de Publicação</span>
                  <p className="text-xs text-muted-foreground">
                    {edit.isTravelPackageMode
                      ? "Pacote Turístico / Roteiro Completo (sem frete físico, com itinerário e inclusões)"
                      : "Produto Físico / Souvenir / Mala (com frete e logística tradicional)"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant={edit.isTravelPackageMode ? "default" : "outline"}
                  onClick={() => edit.setIsTravelPackageMode(true)} /* focus-visible: */
                  className="rounded-lg text-xs font-semibold h-11 px-3 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Pacote Turístico
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={!edit.isTravelPackageMode ? "default" : "outline"}
                  onClick={() => edit.setIsTravelPackageMode(false)} /* focus-visible: */
                  className="rounded-lg text-xs font-semibold h-11 px-3 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Produto Físico
                </Button>
              </div>
            </div>
          )}

          {edit.isTravelPackageMode && (
            <div id="turismo" className="scroll-mt-32 mb-8">
              <Tabs
                value={travelSectionTab}
                onValueChange={(v) => setTravelSectionTab(v as typeof travelSectionTab)}
                className="w-full space-y-4"
              >
                <TabsList className="flex items-center justify-start bg-muted p-1 rounded-lg h-11 min-h-11 gap-1 overflow-x-auto no-scrollbar max-w-full">
                  <TabsTrigger value="roteiro" className="rounded-md text-xs font-bold whitespace-nowrap shrink-0 px-3 h-9">
                    Roteiro & Destino
                  </TabsTrigger>
                  <TabsTrigger value="hospedagem" className="rounded-md text-xs font-bold whitespace-nowrap shrink-0 px-3 h-9">
                    Hospedagem
                  </TabsTrigger>
                  <TabsTrigger value="transporte" className="rounded-md text-xs font-bold whitespace-nowrap shrink-0 px-3 h-9">
                    Transporte & Saídas
                  </TabsTrigger>
                  <TabsTrigger value="tarifas" className="rounded-md text-xs font-bold whitespace-nowrap shrink-0 px-3 h-9">
                    Tarifas & Quartos
                  </TabsTrigger>
                  <TabsTrigger value="inclusoes" className="rounded-md text-xs font-bold whitespace-nowrap shrink-0 px-3 h-9">
                    Inclusões & Regras
                  </TabsTrigger>
                  <TabsTrigger value="reserva" className="rounded-md text-xs font-bold whitespace-nowrap shrink-0 px-3 h-9">
                    Reserva & IA
                  </TabsTrigger>
                  <TabsTrigger value="pagina_web" className="rounded-md text-xs font-bold whitespace-nowrap shrink-0 px-3 h-9">
                    Página Web & PDF
                  </TabsTrigger>
                </TabsList>

                <TabsContent value={travelSectionTab} className="m-0">
                  <TravelPackageForm
                    value={edit.travelData}
                    onChange={edit.handleTravelDataChange}
                    priceCents={edit.livePriceCents}
                    activeSection={travelSectionTab}
                    formValues={{
                      title: edit.liveTitle,
                      description: edit.liveDescription,
                      price_cents: edit.livePriceCents,
                      compare_at_cents: edit.liveCompareCents,
                      brand: edit.liveBrand,
                    }}
                    onTitleChange={(e) => edit.setLiveTitle(e.target.value)}
                    onPriceChange={edit.handleTravelPriceChange}
                    onComparePriceChange={edit.handleTravelComparePriceChange}
                    categoriesList={categories}
                    storeName={store?.name}
                    storePhone={store?.phone || store?.settings?.whatsapp}
                  />
                </TabsContent>
              </Tabs>
            </div>
          )}

          <div id="geral" className="scroll-mt-32">
            <ProductEditGeneralForm
              product={product}
              categories={categories}
              productTypes={productTypes}
              brands={brands}
              nicheCtx={nicheCtx}
              latestAttributes={edit.latestAttributes}

              onSavingChange={edit.setIsSavingGeneral}
              variants={edit.variants}
              onTitleChange={edit.setLiveTitle}
              onDescriptionChange={edit.setLiveDescription}
              onBrandChange={edit.setLiveBrand}
              onPriceChange={edit.setLivePriceCents}
              onCompareChange={edit.setLiveCompareCents}
              onCostChange={edit.setLiveCostCents}
              onStatusChange={edit.setLiveStatus}
            />
          </div>

          {!edit.isTravelPackageMode && (
            <div id="especificacoes-nicho" className="scroll-mt-32 pt-12 border-t">
              <div className="mb-6">
                <h2 className="text-xl font-bold flex items-center gap-2">
                  <Boxes className="size-5 text-primary" /> Especificações
                </h2>
              </div>
              <ProductSpecsTab
                attributes={edit.nicheAttributes}
                onChange={edit.handleNicheAttributesChange}
                nicheContext={nicheCtx}
                nicheId={semantics.nicheId}
                selectedProductType={productTypes.find((pt: any) => pt.id === product.type_id) || null}
                synchronizedLogistics={{
                  weightKg: Number(product.weight_kg) || 0,
                  widthCm: Number(product.width_cm) || 0,
                  heightCm: Number(product.height_cm) || 0,
                  lengthCm: Number(product.length_cm) || 0,
                  logistics: (product.attributes as any)?.logistics || {},
                  onJumpToPackaging: () => {
                    const el = document.getElementById("geral");
                    if (el) el.scrollIntoView({ behavior: "smooth" });
                  },
                }}
              />
            </div>
          )}

          {nicheCtx.isFoodBusiness && (
            <div id="especificacoes" className="scroll-mt-32 pt-12 border-t">
              <ProductFoodSpecsCard
                value={edit.foodSpecs}
                onChange={edit.handleFoodSpecsChange}
              />
            </div>
          )}

          <div id="midias" className="scroll-mt-32 pt-12 border-t">
            <div className="mb-6">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <ImagePlus className="size-5 text-primary" /> Galeria de Fotos
              </h2>
              <p className="text-sm text-muted-foreground">
                Arraste para reordenar, gerencie fotos e vídeos e vincule imagens a variações específicas.
              </p>
            </div>
            <ProductEditMediaManager product={product} />
          </div>

          <div id="variantes" className="scroll-mt-32 pt-12 border-t">
            <div className="mb-6">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <LayoutList className="size-5 text-primary" /> {nicheCtx.variationsSectionTitle}
              </h2>
              <p className="text-sm text-muted-foreground">
                Gerencie o saldo em estoque granular, variações de tamanho, porção, códigos, preços sobrepostos e fotos específicas.
              </p>
            </div>
            <ProductEditVariantsManager
              product={product}

              onVariantsChange={edit.setVariants}
              variants={edit.variants}
              onSave={edit.saveVariants}
              isSaving={edit.isSavingVariants}
              wholesaleEnabled={edit.isWholesaleEnabled}
            />
          </div>

          <div id="opcoes" className="scroll-mt-32 pt-12 border-t">
            <div className="mb-6">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <SlidersHorizontal className="size-5 text-primary" /> Adicionais e Modificadores
              </h2>
              <p className="text-sm text-muted-foreground">
                Grupos de complementos que o cliente escolhe ao adicionar ao carrinho (ex: ponto da carne, extras, passeios opcionais).
              </p>
            </div>
            <ProductModifiersCard
              groups={edit.optionGroups}
              selectedGroupIds={edit.selectedOptionGroupIds}
              onSelectedGroupsChange={edit.handleSelectedGroupsChange}
              onGroupsListChange={edit.setOptionGroups}
              store={store}
            />
          </div>

          <div id="distribuicao" className="scroll-mt-32 pt-12 border-t">
            <ProductDistributionPanel productId={product.id} />
          </div>

          <div id="ofertas" className="scroll-mt-32 pt-12 border-t">
            <ProductUpsellCard
              productId={product.id}
              productTitle={product.title}
            />
          </div>

          {nicheCtx.isFoodBusiness && (<div id="ficha-tecnica" className="scroll-mt-32 pt-12 border-t">
            <ProductBomCard
              initialItems={edit.bomItems}
              productPriceCents={edit.livePriceCents}
              onApplyCostToProduct={edit.handleApplyCostToProduct}
              onItemsChange={edit.handleBomItemsChange}
              productId={product.id}
              optionGroups={edit.optionGroups}
              selectedOptionGroupIds={edit.selectedOptionGroupIds}
            />
          </div>

          )}<div id="fiscal" className="scroll-mt-32 pt-12 border-t">
            <ProductFiscalTab
              fiscalData={edit.fiscalData}
              onFiscalDataChange={edit.handleFiscalDataChange}
              onOpenMasterCatalog={() => edit.setIsMasterCatalogOpen(true)}
              nicheId={store?.segment || store?.type}
              isTourism={nicheCtx.isTourismBusiness}
            />
          </div>
        </ProductEditorLayout>

        <MasterCatalogSearchDialog
          open={edit.isMasterCatalogOpen}
          onOpenChange={edit.setIsMasterCatalogOpen}
          onSelectProduct={edit.handleSelectMasterProduct}
        />

        <ProductEditorStickyBar
          entityName={nicheCtx.entityName}
          isSubmitting={edit.isSaving}
          formId="product-edit-general-form"
          status={edit.liveStatus || product.status}
          previewUrl={`/produto/${product.slug}`}
        />
      </div>
    </div>
  );
}
