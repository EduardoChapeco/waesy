import { createFileRoute, useNavigate, useSearch, redirect } from "@tanstack/react-router";
import { useState, useMemo, useEffect, lazy, Suspense } from "react";
import { toast } from "sonner";
import { Tag } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getPublicClassifiedById } from "@/services/classifieds.functions";
import { getUserSession } from "@/services/auth.functions";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";
import { CreateTypePicker } from "@/components/classifieds/creator/create-type-picker";
import { NICHE_CARDS, DESAPEGO_TAXONOMY, type ClassifiedNicheType } from "@/components/classifieds/creator/niche-cards";
import { resolveClassifiedNiche } from "@/lib/classifieds/semantics";
import { z } from "zod";

const SpecializedClassifiedEditor = lazy(() =>
  import("@/components/classifieds/creator/SpecializedClassifiedEditor").then((m) => ({
    default: m.SpecializedClassifiedEditor,
  })),
);

const ClassifiedSearchSchema = z.object({
  tipo: z.string().optional(),
  niche: z.string().optional(),
  sub: z.string().optional(),
  editId: z.string().optional(),
  storeId: z.string().optional(),
});

export const Route = createFileRoute("/_store/conta/classificados/novo")({
  validateSearch: ClassifiedSearchSchema,
  head: () => ({ meta: [{ title: "Criar Classificado | Waesy" }] }),
  beforeLoad: async ({ location }) => {
    const session = await getUserSession().catch(() => null);
    if (!session) {
      throw redirect({
        to: "/entrar",
        search: { returnUrl: location.pathname + (location.searchStr || "") },
      });
    }
  },
  errorComponent: ContaClassificadoNovoErrorComponent,
  component: NovoClassificadoPage,
});

function ContaClassificadoNovoErrorComponent({ error, reset }: { error: unknown; reset?: () => void }) {
  return (
    <RouteErrorFallback
      error={error}
      reset={reset}
      icon={Tag}
      title="Falha ao Carregar Formulário de Anúncio"
      description="Não foi possível preparar o assistente de publicação no momento."
      secondaryHref="/conta/classificados"
      secondaryLabel="Voltar aos Anúncios"
      showErrorDetails
    />
  );
}

export { type TravelLodging, DESAPEGO_TAXONOMY, CANONICAL_LODGING_AMENITIES } from "@/components/classifieds/creator/niche-cards";

function NovoClassificadoPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const rawSearchType = (search?.tipo || search?.niche)?.toLowerCase();
  const selectedType = (
    rawSearchType === "event" || rawSearchType === "evento" || rawSearchType === "eventos" || rawSearchType === "show"
      ? "evento"
      : rawSearchType === "travel" || rawSearchType === "viagem" || rawSearchType === "turismo"
      ? "viagem"
      : rawSearchType === "job" || rawSearchType === "vaga" || rawSearchType === "vagas" || rawSearchType === "emprego"
      ? "vaga"
      : search?.tipo || search?.niche
  ) as ClassifiedNicheType | undefined;
  const editId = search?.editId as string | undefined;
  const storeId = search?.storeId as string | undefined;

  const [initialData, setInitialData] = useState<any>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem("waesy_ai_prefill");
        if (saved) return JSON.parse(saved);
      } catch (e) {}
    }
    return null;
  });
  const [isLoadingEdit, setIsLoadingEdit] = useState<boolean>(!!editId);

  useEffect(() => {
    if (!editId) {
      if (typeof window !== "undefined") {
        try {
          const saved = sessionStorage.getItem("waesy_ai_prefill");
          if (saved) {
            const parsed = JSON.parse(saved);
            const savedNiche = parsed?.attributes?.niche || parsed?.category;
            // Se o usuário navegou explicitamente com ?tipo=x e o prefill é incompatível, descarta prefill residual
            if (selectedType && savedNiche && savedNiche !== selectedType && savedNiche !== "goods") {
              sessionStorage.removeItem("waesy_ai_prefill");
              setInitialData(null);
            } else {
              setInitialData(parsed);
            }
            setIsLoadingEdit(false);
            return;
          }
        } catch (e) {}
      }
      setInitialData(null);
      setIsLoadingEdit(false);
      return;
    }

    let isMounted = true;
    setIsLoadingEdit(true);
    getPublicClassifiedById({ data: editId })
      .then((res) => {
        if (!isMounted) return;
        if (res && res.classified) {
          setInitialData(res.classified);
        } else {
          toast.error("Anúncio não encontrado para edição.");
        }
      })
      .catch((err) => {
        console.error("Erro ao carregar anúncio para edição:", err);
        toast.error("Falha ao carregar anúncio.");
      })
      .finally(() => {
        if (isMounted) setIsLoadingEdit(false);
      });

    return () => {
      isMounted = false;
    };
  }, [editId]);

  const activeNiche = useMemo(() => {
    if (selectedType) {
      return NICHE_CARDS.find((n) => n.id === selectedType);
    }
    if (initialData) {
      const rawNiche = initialData.attributes?.niche || "";
      const normalizeNiche = (id?: string) => {
        if (!id) return undefined;
        const s = id.toLowerCase();
        if (s === "business" || s === "negocio" || s === "negocios") return "negocio";
        if (s === "food" || s === "gastronomia" || s === "alimentacao") return "gastronomia";
        if (s === "travel" || s === "viagem" || s === "turismo") return "viagem";
        if (s === "equipment" || s === "equipamento" || s === "equipamentos") return "equipamento";
        if (s === "donation" || s === "doacao" || s === "doacoes") return "doacao";
        if (s === "job" || s === "vaga" || s === "vagas" || s === "emprego") return "vaga";
        if (s === "agri" || s === "agro" || s === "maquinario") return "agro";
        if (s === "pharmacy" || s === "farmacia") return "farmacia";
        if (s === "real_estate" || s === "imovel" || s === "imoveis") return "imovel";
        if (s === "vehicle" || s === "veiculo" || s === "veiculos") return "veiculo";
        if (s === "goods" || s === "desapego" || s === "produtos") return "desapego";
        if (s === "digital" || s === "infoproduto") return "digital";
        if (s === "hospitality" || s === "hospitality_stay" || s === "hospedagem" || s === "temporada") return "hospedagem";
        if (s === "service" || s === "servico" || s === "servicos") return "servico";
        if (s === "subscription" || s === "assinatura" || s === "assinaturas") return "assinatura";
        if (s === "pharmacy" || s === "farmacia") return "farmacia";
        if (s === "market" || s === "mercado") return "mercado";
        if (s === "event" || s === "evento" || s === "eventos" || s === "show") return "evento";
        return s;
      };

      const normalizedSaved = normalizeNiche(rawNiche);
      if (normalizedSaved) {
        const found = NICHE_CARDS.find((n) => n.id === normalizedSaved);
        if (found) return found;
      }

      if (initialData.category === "event" || initialData.attributes?.niche === "evento") {
        return NICHE_CARDS.find((n) => n.id === "evento");
      }
      if (initialData.category === "travel") {
        return NICHE_CARDS.find((n) => n.id === "viagem");
      }
      if (initialData.category === "equipment") {
        return NICHE_CARDS.find((n) => n.id === "equipamento");
      }
      if (initialData.category === "donation") {
        return NICHE_CARDS.find((n) => n.id === "doacao");
      }
      if (initialData.category === "real_estate") {
        return initialData.deal_type === "temporada"
          ? NICHE_CARDS.find((n) => n.id === "hospedagem")
          : NICHE_CARDS.find((n) => n.id === "imovel");
      }
      if (initialData.category === "vehicle") {
        return NICHE_CARDS.find((n) => n.id === "veiculo");
      }
      if (initialData.category === "job" || initialData.category === "job_offer") {
        return NICHE_CARDS.find((n) => n.id === "vaga");
      }
      if (initialData.category === "service") {
        return initialData.pricing_model === "recurring" || initialData.attributes?.niche === "assinatura"
          ? NICHE_CARDS.find((n) => n.id === "assinatura")
          : NICHE_CARDS.find((n) => n.id === "servico");
      }
      if (initialData.category === "food" || initialData.category === "gastronomia") {
        return NICHE_CARDS.find((n) => n.id === "gastronomia");
      }
      if (initialData.category === "business" || initialData.category === "negocio" || initialData.attributes?.is_business_sale) {
        return NICHE_CARDS.find((n) => n.id === "negocio");
      }
      if (initialData.category === "pharmacy" || initialData.category === "farmacia") {
        return NICHE_CARDS.find((n) => n.id === "farmacia");
      }
      if (initialData.category === "market" || initialData.category === "mercado") {
        return NICHE_CARDS.find((n) => n.id === "mercado");
      }
      if (initialData.category === "sale") {
        return initialData.is_digital || initialData.digital_file_url
          ? NICHE_CARDS.find((n) => n.id === "digital")
          : NICHE_CARDS.find((n) => n.id === "desapego");
      }

      // Fallback semântico canonizado
      try {
        const semantic = resolveClassifiedNiche(initialData);
        const mappedId = normalizeNiche(semantic.id);
        if (mappedId) {
          const found = NICHE_CARDS.find((n) => n.id === mappedId);
          if (found) return found;
        }
      } catch (e) {
        // Fallback pass-through
      }
    }
    return undefined;
  }, [selectedType, initialData]);

  if (isLoadingEdit) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6 animate-in fade-in duration-200">
        <div className="space-y-2">
          <Skeleton className="h-11 min-h-11 w-64 rounded-lg" />
          <Skeleton className="h-4 w-96 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Skeleton className="h-12 rounded-lg" />
          <Skeleton className="h-12 rounded-lg" />
        </div>
        <Skeleton className="h-48 w-full rounded-lg" />
        <div className="flex justify-end gap-3">
          <Skeleton className="h-11 w-32 rounded-lg" />
          <Skeleton className="h-11 w-40 rounded-lg" />
        </div>
      </div>
    );
  }

  if (!activeNiche) {
    return (
      <CreateTypePicker
        onSelect={(typeId, sub) =>
          navigate({
            to: "/conta/classificados/novo",
            search: { tipo: typeId, sub: sub || undefined, editId: editId || undefined, storeId: storeId || undefined },
          })
        }
        onAiPrefill={(listing) => {
          let resolvedNiche = (listing.niche as ClassifiedNicheType) || "desapego";
          let resolvedSub = listing.subcategory || undefined;

          // Se o nicho retornado não for um card principal (ex: retornou 'eletronicos'), ajusta
          if (!NICHE_CARDS.some(n => n.id === resolvedNiche)) {
            const desapegoItem = DESAPEGO_TAXONOMY.find(d => d.id === resolvedNiche);
            if (desapegoItem) {
              resolvedSub = desapegoItem.id;
              resolvedNiche = "desapego";
            } else if (listing.category === "vehicle") {
              resolvedNiche = "veiculo";
            } else if (listing.category === "real_estate") {
              resolvedNiche = "imovel";
            } else if (listing.category === "service") {
              resolvedNiche = "servico";
            } else if (listing.category === "job") {
              resolvedNiche = "vaga";
            } else if (listing.category === "travel") {
              resolvedNiche = "viagem";
            } else if (listing.category === "equipment") {
              resolvedNiche = "equipamento";
            } else if (listing.category === "donation") {
              resolvedNiche = "doacao";
            } else {
              resolvedNiche = "desapego";
            }
          }

          const prefillPayload = {
            category: listing.category || "sale",
            title: listing.title || "",
            content: listing.content || listing.description || "",
            description: listing.description || listing.content || "",
            price_cents: listing.price_cents ?? undefined,
            location_name: listing.location || "",
            negotiable: true,
            attributes: {
              ...(listing.attributes || {}),
              niche: resolvedNiche,
              subcategory: resolvedSub,
              pricing_type: listing.price_cents ? "fixed" : "free",
              delivery_type: listing.delivery_type || "pickup",
              search_tags: listing.search_tags || [],
              seo_meta_tags: listing.seo_meta_tags || [],
            },
          };

          if (typeof window !== "undefined") {
            try {
              sessionStorage.setItem("waesy_ai_prefill", JSON.stringify(prefillPayload));
            } catch (e) {}
          }

          setInitialData(prefillPayload);
          navigate({
            to: "/conta/classificados/novo",
            search: {
              tipo: resolvedNiche,
              sub: resolvedSub || undefined,
              storeId: storeId || undefined,
            },
          });
        }}
      />
    );
  }

  return (
    <Suspense fallback={<div className="p-4 max-w-5xl mx-auto"><Skeleton className="min-h-96 w-full rounded-2xl" /></div>}>
      <SpecializedClassifiedEditor
      niche={activeNiche}
      initialData={initialData}
      editId={editId}
      storeId={storeId}
      initialSubcategory={search?.sub}
      onBack={() => {
        if (typeof window !== "undefined") {
          try {
            sessionStorage.removeItem("waesy_ai_prefill");
          } catch (e) {}
        }
        setInitialData(null);
        navigate({ to: "/conta/classificados/novo", search: { editId: editId || undefined, storeId: storeId || undefined } });
      }}
      />
    </Suspense>
  );
}

// CreateTypePicker extraído para @/components/classifieds/creator/create-type-picker.tsx

