/**
 * _store.loja.$slug.tsx — Rota Canônica da Loja / Vitrine Comercial (/loja/:slug)
 * Design Padrão Apple HIG, integrado com CanonicalStoreProfileView e Proteção por Senha.
 */

import { createFileRoute, useNavigate, Link, Outlet, useChildMatches } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LockKey, ArrowLeft, Storefront } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { getPublicStoreProfile, getStorePublicCatalog } from "@/services/catalog.functions";
import { listPublicJobs } from "@/services/jobs.functions";
import { getPublicExperienceDocumentBySlug } from "@/services/builder.functions";
import { listHotpages } from "@/services/hotpage.functions";
import { listActiveBanners } from "@/services/banner.functions";
import { getIdentity } from "@/services/identity.functions";
import { getMuralFeed, getCompanyEmployerStats } from "@/services/social.functions";
import { listStorePublicReviews } from "@/services/cms.functions";
import { listStorePublicSponsors } from "@/services/news.functions";
import { listActiveStoreFlyers } from "@/services/store-flyers.functions";
import { getAdsByStoreId } from "@/services/classifieds.functions";
import { listEntityMembers } from "@/services/association.functions";
import { CanonicalStoreProfileView } from "@/components/commerce/canonical-store-profile-view";
import { StoreAnalyticsInjector } from "@/components/analytics/StoreAnalyticsInjector";
import { UnconfiguredState } from "@/components/state/states";

export const Route = createFileRoute("/_store/loja/$slug")({
  head: ({ loaderData }: any) => {
    const profile = loaderData?.profile;
    const storeName = profile?.name || "Loja Oficial";
    const storeLogo =
      profile?.logoUrl ||
      profile?.logo_url ||
      profile?.avatar_url ||
      profile?.settings?.logoUrl ||
      profile?.settings?.logo_url ||
      profile?.settings?.avatar_url ||
      "/icons/icon-192x192.png";
    const primaryColor =
      profile?.settings?.primaryColor || profile?.settings?.primary_color || undefined;

    const canonicalUrl = `https://waesy.com.br/loja/${profile?.slug || profile?.id || "loja"}`;
    const city = profile?.city || profile?.settings?.city || "Chapecó";
    const state = profile?.state || profile?.settings?.state || "SC";
    const lat = profile?.latitude || profile?.settings?.latitude;
    const lng = profile?.longitude || profile?.settings?.longitude;

    return {
      title: profile?.name
        ? `${profile.name} — Vitrine Oficial, Catálogo & Cartão CNPJ | Waesy Local Marketplace`
        : "Página Oficial da Loja | Waesy Local Marketplace",
      meta: [
        {
          name: "description",
          content:
            profile?.description ||
            `${storeName} em ${city} - ${state}. Catálogo de produtos, cardápio, ficha cadastral CNPJ, endereço, horários de funcionamento e atendimento no Waesy Local Marketplace.`,
        },
        { name: "theme-color", content: primaryColor },
        { name: "apple-mobile-web-app-title", content: storeName },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "mobile-web-app-capable", content: "yes" },
        { property: "og:title", content: `${storeName} — Vitrine Oficial | Waesy Local Marketplace` },
        {
          property: "og:description",
          content:
            profile?.description ||
            `Catálogo oficial, endereço, CNPJ e canais de atendimento de ${storeName} em ${city} - ${state}.`,
        },
        { property: "og:type", content: "business.business" },
        { property: "og:url", content: canonicalUrl },
        { property: "og:image", content: storeLogo },
        { name: "geo.region", content: `BR-${state}` },
        { name: "geo.placename", content: `${city}, ${state}` },
        ...(lat && lng
          ? [
              { name: "geo.position", content: `${lat};${lng}` },
              { name: "ICBM", content: `${lat}, ${lng}` },
            ]
          : []),
      ],
      links: [
        {
          rel: "canonical",
          href: canonicalUrl,
        },
        {
          rel: "manifest",
          href: profile?.id
            ? `/api/pwa/manifest.json?storeId=${profile.id}`
            : "/manifest.json",
        },
        {
          rel: "apple-touch-icon",
          href: storeLogo,
        },
      ],
    };
  },

  loader: async ({ params }) => {
    try {
      const targetStore = params.slug;

      // 1. Resolve store profile first to establish identity boundary and get real UUID
      const profile = await getPublicStoreProfile({ data: { storeId: targetStore } }).catch(() => null);
      const storeId = profile?.id || targetStore;

      // 2. Fetch all dependent collections strictly scoped by storeId (Zero Context Bleeding)
      const [
        docRes,
        catalogRes,
        jobsRes,
        bannersRes,
        flyersRes,
        postsRes,
        reviewsRes,
        sponsorsRes,
        employerStatsRes,
        identityRes,
        adsRes,
        associatedMembersRes,
      ] = await Promise.all([
        getPublicExperienceDocumentBySlug({
          data: { slug: "home", document_type: "storefront", storeId },
        }).catch(() => null),
        getStorePublicCatalog({ data: { storeId } }).catch(() => null),
        listPublicJobs({ data: { storeId } }).catch(() => []),
        listActiveBanners({ data: { storeId } }).catch(() => []),
        listActiveStoreFlyers({ data: { storeSlug: profile?.slug || targetStore, storeId } }).catch(() => []),
        getMuralFeed({ data: { store_id: storeId } }).catch(() => []),
        listStorePublicReviews({ data: { storeId } }).catch(() => []),
        listStorePublicSponsors({ data: { storeId } }).catch(() => []),
        getCompanyEmployerStats({ data: { storeId } }).catch(() => null),
        getIdentity().catch(() => null),
        getAdsByStoreId({ data: { storeId } }).catch(() => []),
        listEntityMembers({ data: { entityStoreId: storeId, status: "approved" } }).catch(() => []),
      ]);

      return {
        profile,
        experienceDoc: (docRes as any)?.data?.document || (docRes as any)?.document || null,
        catalog: catalogRes?.products || [],
        categories: catalogRes?.categories || [],
        jobs: jobsRes || [],
        ads: adsRes || [],
        hotpages: [], // Purged: never leak global homepage hotpages into a private store profile
        banners: bannersRes || [],
        flyers: flyersRes || [],
        posts: Array.isArray(postsRes) ? postsRes : (postsRes as any)?.items || [],
        reviews: reviewsRes || [],
        sponsors: sponsorsRes || [],
        employerStats: employerStatsRes,
        identity: identityRes,
        associatedMembers: associatedMembersRes || [],
        slug: params.slug,
      };
    } catch (err) {
      console.error("[loader:_store.loja.$slug] Unhandled loader error:", err);
      return {
        profile: null,
        experienceDoc: null,
        catalog: [],
        categories: [],
        jobs: [],
        ads: [],
        hotpages: [],
        banners: [],
        flyers: [],
        posts: [],
        reviews: [],
        sponsors: [],
        employerStats: null,
        identity: null,
        slug: params.slug,
      };
    }
  },

  component: StoreSlugRouteSwitch,
});

function StoreSlugRouteSwitch() {
  const childMatches = useChildMatches();
  if (childMatches.length > 0) {
    return <Outlet />;
  }
  return <StoreSlugCanonicalPage />;
}

function StoreSlugCanonicalPage() {
  const data = Route.useLoaderData() as any;
  const navigate = useNavigate();
  const [isUnlocked, setIsUnlocked] = useState<boolean | null>(null);

  const profile = data?.profile;
  const slug = data?.slug;

  // Verificação de Acesso Privado por Senha
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (profile?.access_type === "password_protected") {
      const token = window.sessionStorage.getItem(`store_unlocked_${slug}`);
      if (!token) {
        setIsUnlocked(false);
        navigate({ to: "/loja/$slug/senha", params: { slug } });
      } else {
        setIsUnlocked(true);
      }
    } else {
      setIsUnlocked(true);
    }
  }, [profile?.access_type, slug, navigate]);

  if (!profile) {
    return (
      <div className="py-20 max-w-lg mx-auto px-0 sm:px-4 text-center space-y-4">
        <UnconfiguredState
          title="Empresa Não Encontrada"
          description="A loja ou vitrine que você está procurando não existe ou teve seu endereço alterado."
        />
        <Button asChild variant="outline" className="rounded-lg font-bold text-xs h-11 min-h-11 px-4 gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Link to="/">
            <ArrowLeft size={16} weight="bold" />
            <span>Voltar para o Início</span>
          </Link>
        </Button>
      </div>
    );
  }

  // Se a loja for privada e ainda não tiver desbloqueado, renderiza aviso com link direto
  if (profile.access_type === "password_protected" && isUnlocked === false) {
    return (
      <div className="min-h-96 flex items-center justify-center px-4 py-16 text-center">
        <div className="max-w-sm w-full space-y-4">
          <div className="size-16 rounded-lg bg-muted/60 border border-border/80 flex items-center justify-center mx-auto text-primary">
            <LockKey size={30} weight="duotone" />
          </div>
          <h2 className="text-lg font-bold text-foreground">Acesso Restrito por Senha</h2>
          <p className="text-xs text-muted-foreground">
            Esta vitrine é privada e requer a senha fornecida pelo lojista.
          </p>
          <Button asChild className="w-full h-11 min-h-11 rounded-lg font-bold text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Link to="/loja/$slug/senha" params={{ slug }}>
              Digitar Senha de Acesso
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const isOwner = Boolean(
    data?.identity?.id &&
    (data.identity.store_id === profile.id ||
     data.identity.id === profile.owner_id ||
     data.identity.id === profile.user_id ||
     data.identity.role === "admin" ||
     data.identity.role === "platform_admin" ||
     data.identity.memberships?.some((m: any) => m.store_id === profile.id || m.id === profile.id))
  );

  if (profile.waesy_marketplace_enabled === false && !isOwner) {
    return (
      <div className="min-h-96 flex items-center justify-center px-4 py-16 text-center">
        <div className="max-w-md w-full space-y-4">
          <div className="size-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mx-auto text-primary">
            <Storefront size={30} weight="duotone" />
          </div>
          <h2 className="text-lg font-bold text-foreground">
            {profile.name} opera em App Oficial Próprio
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Esta empresa escolheu atender seus clientes diretamente no seu aplicativo oficial com catálogo digital completo.
          </p>
          <Button
            asChild
            className="w-full h-11 min-h-11 rounded-lg font-bold text-xs gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Link to="/app/$slug" params={{ slug }}>
              <Storefront size={16} weight="bold" />
              <span>Abrir App Oficial de {profile.name}</span>
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      {profile?.id && (
        <StoreAnalyticsInjector
          storeId={profile.id}
          storeSettings={profile.settings || null}
          pageContext="storefront"
        />
      )}
      {isOwner && (
        <div className="bg-primary/10 border-b border-primary/20 px-4 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-foreground">
              Perfil no Marketplace Waesy{profile.waesy_marketplace_enabled === false ? " (oculto ao público · modo App Privado)" : ""}.
            </span>
            <div className="flex items-center gap-2">
              <Button
                asChild
                variant="outline"
                size="default"
                className="h-11 min-h-11 px-4 rounded-lg font-semibold text-xs gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Link to="/app/$slug" params={{ slug }}>
                  <span>Abrir App Oficial</span>
                </Link>
              </Button>
              <Button asChild size="default" className="h-11 min-h-11 px-4 rounded-lg font-semibold text-xs gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Link to="/workspace" search={{ storeId: profile.id }}>
                  <Storefront size={16} weight="bold" />
                  <span>Gerenciar no Workspace</span>
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
      <CanonicalStoreProfileView
        store={profile}
        catalog={data.catalog}
        categories={data.categories}
        banners={data.banners}
        flyers={data.flyers}
        hotpages={data.hotpages}
        jobs={data.jobs}
        ads={data.ads}
        posts={data.posts}
        reviews={data.reviews}
        sponsors={data.sponsors}
        employerStats={data.employerStats}
        associatedMembers={data.associatedMembers || []}
        builderTree={data.experienceDoc?.nodes || null}
        omniPageDoc={
          data.experienceDoc?.settings?.omni_page_published ||
          data.experienceDoc?.settings?.omni_page ||
          null
        }
        isOwner={isOwner}
        source="storefront"
      />
    </>
  );
}
