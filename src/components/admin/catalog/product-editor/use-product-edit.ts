import { useState, useMemo, useRef, useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import type { MasterProductRecord } from "@/lib/data/master-products-catalog";
import type { TravelPackageData } from "@/types/travel-package";
import type { BomItem } from "@/components/admin/catalog/product-bom-card";
import type { FoodSpecsData } from "@/components/admin/catalog/product-food-specs-card";
import type { RawVariant } from "@/types/catalog";
import type { NicheAttributesData } from "./product-specs-tab";
import type { FiscalData } from "./product-fiscal-tab";
import { updateProduct, batchUpsertVariantMatrix } from "@/services/admin-catalog.functions";

export function useProductEdit(
  product: any,
  store: any,
  nicheCtx: any,
  semantics: any,
  optionGroupsList: any[]
) {
  const router = useRouter();

  const [liveTitle, setLiveTitle] = useState(product?.title || "");
  const [liveDescription, setLiveDescription] = useState(product?.description || "");
  const [liveBrand, setLiveBrand] = useState(product?.brand || "");
  const [livePriceCents, setLivePriceCents] = useState(product?.price_cents || 0);
  const [liveCompareCents, setLiveCompareCents] = useState(product?.compare_at_cents || null);
  const [, setLiveCostCents] = useState(product?.cost_cents || null);
  const [liveStatus, setLiveStatus] = useState(product?.status || "draft");
  const [activePreviewImage, setActivePreviewImage] = useState(0);
  const liveAttributesRef = useRef<Record<string, any>>({ ...(product?.attributes || {}) });
  const [latestAttributes, setLatestAttributes] = useState<Record<string, any>>({ ...(product?.attributes || {}) });
  const travelSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const travelPriceSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mergeLiveAttributes = (patch: Record<string, any>) => {
    const next = { ...liveAttributesRef.current, ...patch };
    liveAttributesRef.current = next;
    setLatestAttributes(next);
    return next;
  };

  const initialVariants: RawVariant[] = useMemo(() => {
    return (product?.product_variants || []).map((v: any) => ({
      id: v.id,
      sku: v.sku,
      ean: v.ean,
      attributes: v.attributes || {},
      stock: v.stock_on_hand ?? v.stock ?? 0,
      price_override_cents: v.price_override_cents,
      wholesale_price_cents: v.wholesale_price_cents || null,
      cost_cents: v.cost_cents,
      weight_kg: v.weight_kg,
      image_url: v.image_url,
      status: v.status || "active",
      allow_backorder: v.allow_backorder,
      backorder_lead_time_days: v.backorder_lead_time_days,
      requires_payment_for_backorder: v.requires_payment_for_backorder,
    }));
  }, [product?.product_variants]);

  const [variants, setVariants] = useState<RawVariant[]>(initialVariants);
  const [isSavingVariants, setIsSavingVariants] = useState(false);
  const [isSavingGeneral, setIsSavingGeneral] = useState(false);

  const [optionGroups, setOptionGroups] = useState<any[]>(optionGroupsList || []);
  const initialSelectedGroups = useMemo(() => {
    return (product?.product_option_groups || []).map((g: any) => g.option_group_id || g.option_groups?.id).filter(Boolean);
  }, [product?.product_option_groups]);
  const [selectedOptionGroupIds, setSelectedOptionGroupIds] = useState<string[]>(initialSelectedGroups);

  const initialBom = useMemo(() => ((product?.attributes as any)?.bill_of_materials as BomItem[]) || [], [product]);
  const [bomItems, setBomItems] = useState<BomItem[]>(initialBom);

  const initialFoodSpecs: FoodSpecsData = useMemo(() => {
    const attrs = (product?.attributes as any) || {};
    const specs = attrs.food_specs || attrs;
    return {
      dietaryRestrictions: specs.dietary_restrictions || specs.dietaryRestrictions || [],
      beverageTags: specs.beverage_tags || specs.beverageTags || [],
      servesCount: specs.serves_count || specs.servesCount || "1 pessoa",
      portionWeight: specs.portion_weight || specs.portionWeight || "",
      portionUnit: specs.portion_unit || specs.portionUnit || "g",
      preparationTimeMinutes: product?.preparation_time_days || specs.preparation_time_minutes || specs.preparationTimeMinutes || 15,
      posCode: specs.pos_code || specs.posCode || product?.sku || "",
      barcodeEan: specs.barcode_ean || specs.barcodeEan || product?.ean || "",
      isFreshPricingActive: Boolean(specs.is_fresh_pricing_active ?? specs.isFreshPricingActive),
      freshPricingMode: specs.fresh_pricing_mode || specs.freshPricingMode || "unit",
      avgPieceWeightGrams: specs.avg_piece_weight_grams || specs.avgPieceWeightGrams,
      pricePerKgCents: specs.price_per_kg_cents || specs.pricePerKgCents,
      ripenessEnabled: Boolean(specs.ripeness_enabled ?? specs.ripenessEnabled),
      ripenessStages: specs.ripeness_stages || specs.ripenessStages || ["Verde / Para amadurecer", "De vez / Firme", "Maduro / No ponto", "Bem maduro / Consumo hoje"],
      progressiveDiscounts: specs.progressive_discounts || specs.progressiveDiscounts || [],
    };
  }, [product]);

  const [foodSpecs, setFoodSpecs] = useState<FoodSpecsData>(initialFoodSpecs);

  const initialNicheAttributes: NicheAttributesData = useMemo(() => {
    const attrs = (product?.attributes as any) || {};
    return {
      brand: attrs.brand || product?.brand || "",
      model: attrs.model || "",
      year: attrs.year || "",
      mileage: attrs.mileage || "",
      transmission: attrs.transmission || "",
      fuel_type: attrs.fuel_type || "",
      color: attrs.color || "",
      doors: attrs.doors || "",
      license_plate_end: attrs.license_plate_end || "",
      usable_area: attrs.usable_area || "",
      total_area: attrs.total_area || "",
      bedrooms: attrs.bedrooms || "",
      suites: attrs.suites || "",
      bathrooms: attrs.bathrooms || "",
      parking_spaces: attrs.parking_spaces || "",
      service_duration: attrs.service_duration || "",
      service_modality: attrs.service_modality || "",
      service_warranty: attrs.service_warranty || "",
      weight_kg: attrs.weight_kg || product?.weight_kg || "",
      dimensions: attrs.dimensions || "",
      material: attrs.material || "",
      fit_type: attrs.fit_type || "",
      target_gender: attrs.target_gender || "",
      care_instructions: attrs.care_instructions || "",
      warranty_months: attrs.warranty_months || "",
      origin_region: attrs.origin_region || "",
      storage_temperature: attrs.storage_temperature || "",
      shelf_life_days: attrs.shelf_life_days || "",
      sanitary_registration: attrs.sanitary_registration || "",
      active_ingredient: attrs.active_ingredient || "",
      dosage: attrs.dosage || "",
      anvisa_registration: attrs.anvisa_registration || "",
      prescription_type: attrs.prescription_type || "",
      pet_species: attrs.pet_species || "",
      pet_size: attrs.pet_size || "",
      pet_life_stage: attrs.pet_life_stage || "",
      voltage: attrs.voltage || "",
      item_condition: attrs.item_condition || "",
      anatel_code: attrs.anatel_code || "",
      setup_requirements: attrs.setup_requirements || "",
      units_per_box: attrs.units_per_box || "",
      boxes_per_pallet: attrs.boxes_per_pallet || "",
      dun14_code: attrs.dun14_code || "",
      modality: attrs.modality || "",
      workload_hours: attrs.workload_hours || "",
      venue_name: attrs.venue_name || "",
      custom_fields: attrs.custom_fields || {},
    };
  }, [product]);

  const [nicheAttributes, setNicheAttributes] = useState<NicheAttributesData>(initialNicheAttributes);

  const handleNicheAttributesChange = async (newAttrs: NicheAttributesData) => {
    setNicheAttributes(newAttrs);
    const merged = mergeLiveAttributes({ ...newAttrs });
    try {
      await updateProduct({
        data: {
          id: product.id,
          attributes: merged,
        },
      });
      toast.success("Especificações atualizadas com sucesso!");
    } catch {
      toast.error("Erro ao salvar especificações.");
    }
  };

  const initialFiscalData: FiscalData = useMemo(() => {
    const attrs = (product?.attributes as any) || {};
    const fiscal = attrs.fiscal || {};
    return {
      ncm_code: fiscal.ncm_code || "",
      cest_code: fiscal.cest_code || "",
      ibs_rate: fiscal.ibs_rate || 0,
      cbs_rate: fiscal.cbs_rate || 0,
      cfop_default: fiscal.cfop_default || "5.102",
      tax_regime: fiscal.tax_regime || "simples_nacional",
      cadastur_code: fiscal.cadastur_code || "",
      service_code: fiscal.service_code || "",
    };
  }, [product]);

  const [fiscalData, setFiscalData] = useState<FiscalData>(initialFiscalData);

  const handleFiscalDataChange = async (newFiscal: FiscalData) => {
    setFiscalData(newFiscal);
    const merged = mergeLiveAttributes({ fiscal: newFiscal });
    try {
      await updateProduct({
        data: {
          id: product.id,
          attributes: merged,
        },
      });
      toast.success("Dados fiscais atualizados com sucesso!");
    } catch {
      toast.error("Erro ao salvar dados fiscais.");
    }
  };

  const [isMasterCatalogOpen, setIsMasterCatalogOpen] = useState(false);

  const isTourismStore =
    semantics.nicheId === "tourism" ||
    Boolean(nicheCtx.isTourismBusiness) ||
    store?.segment === "tourism_agency" ||
    store?.type === "tourism_agency" ||
    store?.settings?.segment === "tourism_agency" ||
    Boolean((product?.attributes as any)?.travel);

  const [isTravelPackageMode, setIsTravelPackageMode] = useState<boolean>(
    Boolean((product?.attributes as any)?.travel) || isTourismStore
  );

  const isGroceryStore =
    semantics.nicheId === "supermarket" ||
    semantics.nicheId === "convenience" ||
    semantics.nicheId === "grocery" ||
    store?.segment === "supermarket" ||
    store?.segment === "grocery" ||
    store?.segment === "convenience";

  const isGroceryMode = Boolean(isTravelPackageMode) === false && isGroceryStore;

  const initialTravelData: Partial<TravelPackageData> = useMemo(() => {
    const saved = (product?.attributes as any)?.travel;
    if (saved) return saved;
    return {
      destination: { name: "", region: "", country: "Brasil", flight_summary: "" },
      resort: { name: "", meal_plan: "Café da Manhã", duration_text: "", guests_text: "", badges: [], bio_bullets: [] },
      inclusions: [],
      itinerary_days: [],
    };
  }, [product]);

  const [travelData, setTravelData] = useState<Partial<TravelPackageData>>(initialTravelData);

  const mediaUrls = useMemo(() => {
    return (product?.product_media || []).map((m: any) => m.url).filter(Boolean);
  }, [product?.product_media]);

  const handleSelectMasterProduct = async (p: MasterProductRecord) => {
    if (!product) return;
    setLiveTitle(p.name);
    setLiveDescription(p.description);
    setLiveBrand(p.brand_name);
    setLivePriceCents(p.suggested_price_cents);
    try {
      await updateProduct({
        data: {
          id: product.id,
          title: p.name,
          description: p.description,
          brand: p.brand_name,
          price_cents: p.suggested_price_cents,
          ean: p.barcode_ean || product.ean,
          attributes: {
            ...(product.attributes || {}),
            ncm_code: p.ncm_code,
            cest_code: p.cest_code,
            ibs_rate: p.ibs_rate,
            cbs_rate: p.cbs_rate,
            cfop_default: p.cfop_default,
            tax_regime: p.tax_tribute_group,
            master_catalog_id: p.barcode_ean,
          },
        },
      });
      toast.success(`"${p.name}" sincronizado com sucesso do Catálogo Central (NCM ${p.ncm_code})!`);
      router.invalidate();
    } catch (err: any) {
      toast.error("Erro ao sincronizar com catálogo central: " + (err?.message || "Tente novamente."));
    }
  };

  const handleFoodSpecsChange = async (newSpecs: FoodSpecsData) => {
    setFoodSpecs(newSpecs);
    try {
      await updateProduct({
        data: {
          id: product.id,
          preparation_time_days: newSpecs.preparationTimeMinutes,
          ean: newSpecs.barcodeEan?.trim() || product.ean,
          attributes: {
            ...(product.attributes || {}),
            dietary_restrictions: newSpecs.dietaryRestrictions,
            beverage_tags: newSpecs.beverageTags,
            serves_count: newSpecs.servesCount,
            portion_weight: newSpecs.portionWeight,
            portion_unit: newSpecs.portionUnit,
            preparation_time_minutes: newSpecs.preparationTimeMinutes,
            pos_code: newSpecs.posCode,
            barcode_ean: newSpecs.barcodeEan,
            is_fresh_pricing_active: newSpecs.isFreshPricingActive,
            fresh_pricing_mode: newSpecs.freshPricingMode,
            avg_piece_weight_grams: newSpecs.avgPieceWeightGrams,
            price_per_kg_cents: newSpecs.pricePerKgCents,
            ripeness_enabled: newSpecs.ripenessEnabled,
            ripeness_stages: newSpecs.ripenessStages,
            progressive_discounts: newSpecs.progressiveDiscounts,
          },
        },
      });
      toast.success("Especificações atualizadas com sucesso!");
    } catch {
      toast.error("Erro ao salvar especificações.");
    }
  };

  const handleTravelDataChange = (newTravel: Partial<TravelPackageData>) => {
    setTravelData(newTravel);
    const merged = mergeLiveAttributes({ travel: newTravel });
    if (travelSaveTimerRef.current) {
      clearTimeout(travelSaveTimerRef.current);
    }
    travelSaveTimerRef.current = setTimeout(async () => {
      try {
        await updateProduct({
          data: {
            id: product.id,
            is_physical: isTravelPackageMode ? false : undefined,
            attributes: merged,
          },
        });
      } catch (e) {
        console.warn("[EditProductPage] Falha ao atualizar dados de viagem:", e);
        toast.error("Falha ao sincronizar alterações do pacote.");
      }
    }, 500);
  };

  const handleTravelPriceChange = (cents: number) => {
    setLivePriceCents(cents);
    if (!product?.id) return;
    if (travelPriceSaveTimerRef.current) clearTimeout(travelPriceSaveTimerRef.current);
    travelPriceSaveTimerRef.current = setTimeout(async () => {
      try {
        await updateProduct({ data: { id: product.id, price_cents: cents } });
      } catch (e) {
        console.warn("[EditProductPage] Falha ao salvar preço do pacote:", e);
        toast.error("Falha ao sincronizar preço do pacote.");
      }
    }, 600);
  };

  const handleTravelComparePriceChange = (cents: number) => {
    const normalized = cents > 0 ? cents : null;
    setLiveCompareCents(normalized);
    if (!product?.id) return;
    if (travelPriceSaveTimerRef.current) clearTimeout(travelPriceSaveTimerRef.current);
    travelPriceSaveTimerRef.current = setTimeout(async () => {
      try {
        await updateProduct({ data: { id: product.id, compare_at_cents: normalized } });
      } catch (e) {
        console.warn("[EditProductPage] Falha ao salvar preço comparativo:", e);
      }
    }, 600);
  };

  useEffect(() => {
    if (!product?.id) return;
    setLiveTitle(product.title || "");
    setLiveDescription(product.description || "");
    setLiveBrand(product.brand || "");
    setLivePriceCents(product.price_cents || 0);
    setLiveCompareCents(product.compare_at_cents || null);
    setLiveStatus(product.status || "draft");
    const attrs = { ...(product.attributes || {}) };
    liveAttributesRef.current = attrs;
    setLatestAttributes(attrs);
    if ((attrs as any)?.travel) {
      setTravelData((attrs as any).travel);
    }
    return () => {
      if (travelSaveTimerRef.current) clearTimeout(travelSaveTimerRef.current);
      if (travelPriceSaveTimerRef.current) clearTimeout(travelPriceSaveTimerRef.current);
    };
  }, [product?.id, product?.updated_at]);

  const handleApplyCostToProduct = async (calculatedCostCents: number) => {
    setLiveCostCents(calculatedCostCents);
    try {
      await updateProduct({
        data: {
          id: product.id,
          cost_cents: calculatedCostCents,
        },
      });
      router.invalidate();
    } catch {
      toast.error("Erro ao aplicar custo da ficha técnica ao produto.");
    }
  };

  const handleBomItemsChange = async (newItems: BomItem[]) => {
    setBomItems(newItems);
    if (Boolean(product) === false) return;
    const merged = mergeLiveAttributes({
      bill_of_materials: newItems,
      bom_items: newItems,
    });
    try {
      await updateProduct({
        data: {
          id: product.id,
          attributes: merged,
        },
      });
      toast.success("Ficha técnica salva com sucesso!");
    } catch {
      toast.error("Erro ao salvar composição de insumos.");
    }
  };

  const handleSelectedGroupsChange = async (newSelectedIds: string[]) => {
    setSelectedOptionGroupIds(newSelectedIds);
    try {
      await updateProduct({
        data: {
          id: product.id,
          option_group_ids: newSelectedIds,
        },
      });
      router.invalidate();
      toast.success("Vínculo de adicionais atualizado no produto!");
    } catch {
      toast.error("Erro ao salvar adicionais vinculados.");
    }
  };

  const saveVariants = async (matrixToSave?: RawVariant[]) => {
    if (!product?.id) return false;
    const toSave = matrixToSave || variants;
    setIsSavingVariants(true);
    try {
      await batchUpsertVariantMatrix({
        data: {
          product_id: product.id,
          matrix: toSave.map((v) => ({
            id: v.id,
            sku: v.sku,
            ean: v.ean,
            attributes: Object.fromEntries(
              Object.entries(v.attributes || {}).map(([k, val]) => [k, String(val ?? "")])
            ),
            price_override_cents: v.price_override_cents ?? null,
            wholesale_price_cents: v.wholesale_price_cents ?? null,
            stock: v.stock ?? 0,
            original_stock: v.original_stock,
            cost_cents: v.cost_cents ?? null,
            weight_kg: v.weight_kg ?? null,
            image_url: v.image_url ?? null,
            status: (v.status as any) || "active",
            allow_backorder: v.allow_backorder,
            backorder_lead_time_days: v.backorder_lead_time_days,
            requires_payment_for_backorder: v.requires_payment_for_backorder,
          })),
        },
      });
      toast.success("Matriz de variações salva com sucesso!");
      router.invalidate();
      return true;
    } catch (e: unknown) {
      toast.error((e instanceof Error ? e.message : String(e)) || "Erro ao salvar matriz de variações.");
      return false;
    } finally {
      setIsSavingVariants(false);
    }
  };

  return {
    liveTitle,
    setLiveTitle,
    liveDescription,
    setLiveDescription,
    liveBrand,
    setLiveBrand,
    livePriceCents,
    setLivePriceCents,
    liveCompareCents,
    setLiveCompareCents,
    setLiveCostCents,
    liveStatus,
    setLiveStatus,
    latestAttributes,
    activePreviewImage,
    setActivePreviewImage,
    variants,
    setVariants,
    saveVariants,
    isSavingVariants,
    isSavingGeneral,
    setIsSavingGeneral,
    isSaving: isSavingGeneral || isSavingVariants,
    optionGroups,
    setOptionGroups,
    selectedOptionGroupIds,
    handleSelectedGroupsChange,
    bomItems,
    handleBomItemsChange,
    handleApplyCostToProduct,
    foodSpecs,
    handleFoodSpecsChange,
    nicheAttributes,
    handleNicheAttributesChange,
    fiscalData,
    setFiscalData,
    handleFiscalDataChange,
    isMasterCatalogOpen,
    setIsMasterCatalogOpen,
    handleSelectMasterProduct,
    isTourismStore,
    isTravelPackageMode,
    setIsTravelPackageMode,
    isGroceryMode,
    travelData,
    handleTravelDataChange,
    handleTravelPriceChange,
    handleTravelComparePriceChange,
    mediaUrls,
    isWholesaleEnabled: Boolean(
      store?.wholesale_enabled ||
      store?.settings?.wholesale_enabled ||
      store?.settings?.wholesale_mode ||
      store?.settings?.b2b_enabled ||
      (Array.isArray(store?.settings?.enabled_modules) && store.settings.enabled_modules.includes("wholesale"))
    ),
  };
}
