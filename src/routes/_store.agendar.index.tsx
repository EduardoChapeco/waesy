import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Scissors, Clock, CalendarDots, CheckCircle, CircleNotch, Star, ShieldCheck, Phone, User, CaretRight, Ticket, Heartbeat, PawPrint, Barbell, Storefront } from "@phosphor-icons/react";
import { RouteErrorFallback } from "@/components/state/route-error-fallback";
import { Tag } from "lucide-react";
import { listBookingServices, createAppointment, listMyPassesForService, getAvailableSlots } from "@/services/booking.functions";
import { listPublicStorePackages } from "@/services/service-packages.functions";
import { ServicePackagesRail } from "@/components/commerce/service-packages-rail";
import { listActiveBanners } from "@/services/banner.functions";
import { listHotpages } from "@/services/hotpage.functions";
import { BannerHeroCarousel } from "@/components/commerce/banner-hero-carousel";
import { HotpagesRail } from "@/components/commerce/hotpages-rail";
import { HorizontalRail } from "@/components/commerce/horizontal-rail";
import { DiscoveryControlBar, type ViewModeType, type FilterChipOption } from "@/components/commerce/discovery-control-bar";
import { NativeMobileHeader } from "@/components/navigation/native-mobile-header";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_store/agendar/")({
  head: () => ({
    meta: [
      { title: "Serviços e Agendamentos | Waesy" },
      {
        name: "description",
        content:
          "Agende horários em barbearias, salões, clínicas, estética, pet shops e bem-estar na sua cidade.",
      },
    ],
  }),
  loader: async () => {
    try {
      const [banners, hotpages, packages] = await Promise.all([
        listActiveBanners({ data: { placement: "agenda" } }).catch(() => []),
        listHotpages({ data: { module: "agenda" } }).catch(() => []),
        listPublicStorePackages().catch(() => []),
      ]);
      return { banners, hotpages, packages };
    } catch (err) {
      console.error("[loader:_store.agendar.index] Unhandled error:", err);
      return { banners: [], hotpages: [], packages: [] };
    }
  },
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      error={error}
      reset={reset}
      title="Instabilidade ao carregar agendamentos"
      description="Não foi possível carregar os serviços e agendamentos no momento."
    />
  ),
  component: BookingIndexPage,
});

const BOOKING_CATEGORIES: FilterChipOption[] = [
  { id: "todos", label: "Tudo", icon: Tag },
  { id: "barbearia", label: "Barbearias", icon: Scissors },
  { id: "salao_cabelo", label: "Salão e Cabelo", icon: Scissors },
  { id: "unhas_manicure", label: "Unhas e Manicure", icon: Star },
  { id: "estetica_massagem", label: "Estética e Massagem", icon: Star },
  { id: "saude_fisioterapia", label: "Saúde e Fisioterapia", icon: Heartbeat },
  { id: "pet_shop", label: "Pet Shop e Banho", icon: PawPrint },
  { id: "personal_fitness", label: "Personal e Aulas", icon: Barbell },
];

const CATEGORY_NAMES: Record<string, string> = {
  barbearia: "Barbearias & Cuidados Masculinos",
  salao_cabelo: "Salão de Beleza & Cabelos",
  unhas_manicure: "Unhas, Manicure & Spa dos Pés",
  estetica_massagem: "Estética Avançada, Spa & Massagens",
  saude_fisioterapia: "Saúde, Fisioterapia & Bem-Estar",
  pet_shop: "Pets",
  personal_fitness: "Fitness",
};

function BookingIndexPage() {
  const { banners, hotpages, packages } = ((Route.useLoaderData?.() as any) || {});
  const queryClient = useQueryClient();

  const [selectedCategory, setSelectedCategory] = useState("todos");
  const [viewMode, setViewMode] = useState<ViewModeType>("grid");
  const [search, setSearch] = useState("");

  // Estado do Sheet lateral de agendamento rápido
  const [selectedService, setSelectedService] = useState<any | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [selectedModality, setSelectedModality] = useState<"in_store" | "at_home" | "online">("in_store");
  const [serviceAddressStreet, setServiceAddressStreet] = useState("");
  const [serviceAddressNeighborhood, setServiceAddressNeighborhood] = useState("");
  const [selectedPassId, setSelectedPassId] = useState<string | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [isSuccess, setIsSuccess] = useState(false);

  // Consulta de serviços reais no Supabase via BFF
  const { data: servicesResult, isLoading } = useQuery({
    queryKey: ["booking-services", selectedCategory, search],
    queryFn: () =>
      listBookingServices({
        data: {
          category: selectedCategory === "todos" ? undefined : selectedCategory,
          search: search || undefined,
        },
      }),
  });

  const services = servicesResult?.data || [];

  // Horários disponíveis para o serviço selecionado no Sheet
  const { data: slotsResult, isLoading: isLoadingSlots } = useQuery({
    queryKey: ["service-slots", selectedService?.id, selectedDate, selectedModality],
    queryFn: () =>
      getAvailableSlots({
        data: { service_id: selectedService.id, date: selectedDate, modality: selectedModality },
      }),
    enabled: !!selectedService?.id && !!selectedDate,
  });

  const slots = slotsResult?.data || [];

  // Passes ativos para o serviço selecionado
  const { data: activePasses } = useQuery({
    queryKey: ["my-service-passes", selectedService?.id],
    queryFn: () => listMyPassesForService({ data: { service_id: selectedService.id } }),
    enabled: !!selectedService?.id,
  });

  // Mutação de Agendamento Real
  const appointmentMutation = useMutation({
    mutationFn: () => {
      const scheduledIso = selectedSlot
        ? selectedSlot
        : new Date(selectedDate + "T14:00:00.000Z").toISOString();

      return createAppointment({
        data: {
          service_id: selectedService.id,
          guest_name: guestName,
          guest_phone: guestPhone,
          scheduled_at: scheduledIso,
          notes: notes || undefined,
          pass_id: selectedPassId || undefined,
          modality: selectedModality,
          service_address:
            selectedModality === "at_home" &&
            (serviceAddressStreet.trim() || serviceAddressNeighborhood.trim())
              ? {
                  street: serviceAddressStreet.trim() || undefined,
                  neighborhood: serviceAddressNeighborhood.trim() || undefined,
                }
              : null,
        },
      });
    },
    onSuccess: () => {
      setIsSuccess(true);
      toast.success(
        selectedPassId
          ? "Agendamento confirmado com 1 crédito do seu pacote!"
          : "Horário reservado com sucesso!"
      );
      queryClient.invalidateQueries({ queryKey: ["my-service-passes"] });
      queryClient.invalidateQueries({ queryKey: ["service-slots"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Erro ao agendar horário.");
    },
  });

  const handleOpenBookingSheet = (service: any, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setSelectedService(service);
    setSelectedSlot(null);
    setSelectedPassId(null);
    setSelectedModality(
      service?.modality === "at_home" || service?.modality === "online" ? service.modality : "in_store",
    );
    setServiceAddressStreet("");
    setServiceAddressNeighborhood("");
    setIsSuccess(false);
  };

  const handleSubmitBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName || !guestPhone) {
      toast.error("Por favor, preencha seu nome e telefone para confirmação.");
      return;
    }
    if (!selectedSlot && slots.length > 0) {
      toast.error("Por favor, selecione um horário disponível.");
      return;
    }
    appointmentMutation.mutate();
  };

  // Agrupamento por categorias para o Modo Feed
  const servicesByCategory = useMemo(() => {
    const map = new Map<string, any[]>();
    services.forEach((s: any) => {
      const cat = s.category || "geral";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(s);
    });

    return Array.from(map.entries()).map(([catKey, items]) => ({
      categoryKey: catKey,
      categoryName: CATEGORY_NAMES[catKey] || catKey.toUpperCase(),
      items,
    }));
  }, [services]);

  // Próximos 7 dias para seleção rápida no Sheet
  const nextDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().split("T")[0];
    const weekday = d.toLocaleDateString("pt-BR", { weekday: "short" }).toUpperCase();
    const dayNum = d.getDate();
    return { iso, weekday, dayNum };
  });

  return (
    <div className="w-full max-w-5xl mx-auto px-0 sm:px-4 md:px-0 space-y-6 pb-24">
      <div className="-mx-4 sm:-mx-5">
        <NativeMobileHeader
          title="Agendar"
          centerTitle
          backTo="/"
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar serviço, clínica ou salão..."
        />
      </div>
      {/* ── Cabeçalho Inpage Desktop (Apple HIG) ── */}
      <div className="hidden md:flex items-center justify-between pt-2 pb-4 border-b border-border">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Agendamentos</h1>
          <p className="text-xs text-muted-foreground mt-1">
            Horários em barbearias, salões, clínicas e bem-estar
          </p>
        </div>
      </div>
      {/* ── Banners Temáticos de Serviços (se configurados) ── */}
      {banners && banners.length > 0 && <BannerHeroCarousel banners={banners} />}
      {hotpages && hotpages.length > 0 && <HotpagesRail hotpages={hotpages} cleanMode={true} />}
      {packages && packages.length > 0 && <ServicePackagesRail packages={packages} />}

      {/* ── BARRA DE CONTROLE CANÔNICA (DiscoveryControlBar) ── */}
      <DiscoveryControlBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar serviço, barbearia, salão, massagem ou profissional..."
        categories={BOOKING_CATEGORIES}
        activeCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        allowedViewModes={["feed", "grid", "list"]}
        hideMobileSearch={true}
      />

      {/* ── ESTADOS DE CARREGAMENTO E VAZIO ── */}
      {isLoading ? (
        <div className="flex justify-center py-24">
          <CircleNotch size={32} className="animate-spin motion-reduce:animate-none text-muted-foreground" />
        </div>
      ) : services.length === 0 ? (
        <div className="py-24 text-center space-y-3 bg-card rounded-lg border border-border/40 p-8">
          <Scissors size={40} className="text-muted-foreground/40 mx-auto" />
          <h2 className="text-base font-bold text-foreground">
            Nenhum serviço disponível no momento
          </h2>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            Tente selecionar outra categoria ou buscar por outro termo.
          </p>
        </div>
      ) : (
        <>
          {/* ── MODO 1: FEED DE CARROSSÉIS PADRONIZADOS ── */}
          {viewMode === "feed" && (
            <div className="space-y-10">
              {servicesByCategory.map(({ categoryKey, categoryName, items }) => (
                <HorizontalRail
                  key={categoryKey}
                  title={categoryName}
                  hideHeader={true}
                  actionLabel="Ver todos"
                  onAction={() => {
                    setSelectedCategory(categoryKey);
                    setViewMode("grid");
                  }}
                >
                  {items.map((service: any) => (
                    <div
                      key={service.id}
                      className="min-w-72 sm:min-w-78 max-w-83 rounded-lg bg-card border border-border/60 overflow-hidden hover:border-foreground/30 transition-colors duration-200 flex flex-col justify-between shrink-0 group select-none"
                    >
                      <Link
                        to="/agendar/$id"
                        params={{ id: service.id }}
                        className="block cursor-pointer"
                      >
                        {/* Imagem do Serviço */}
                        <div className="aspect-16/10 relative overflow-hidden bg-muted">
                          {service.image_url ? (
                            <img
                              src={service.image_url}
                              alt={service.title}
                              className="size-full object-cover group-hover:scale-105 transition-transform duration-200"
                              loading="lazy"
                            />
                          ) : (
                            <div className="size-full flex items-center justify-center text-muted-foreground/40">
                              <Storefront size={32} />
                            </div>
                          )}
                          <div className="absolute top-2.5 left-2.5 flex items-center gap-2">
                            <span className="bg-card text-foreground text-xs font-mono font-bold px-2 py-1 rounded-lg border border-border">
                              {service.category || "Geral"}
                            </span>
                            {service.duration_minutes && (
                              <span className="bg-card text-foreground text-xs font-mono font-bold px-2 py-1 rounded-lg border border-border flex items-center gap-1">
                                <Clock size={11} />
                                <span>{service.duration_minutes}m</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Informações */}
                        <div className="p-4 space-y-2 text-xs">
                          {service.stores?.name && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Storefront size={13} className="text-primary" />
                              <span className="font-semibold line-clamp-1">{service.stores.name}</span>
                            </div>
                          )}
                          <h3 className="font-bold text-sm text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                            {service.title}
                          </h3>
                          {service.description && (
                            <p className="text-muted-foreground line-clamp-2 leading-relaxed text-xs">
                              {service.description}
                            </p>
                          )}
                        </div>
                      </Link>

                      {/* Preço e Botão */}
                      <div className="p-4 pt-2 border-t border-border flex items-center justify-between">
                        <span className="font-mono font-black text-base text-foreground">
                          {formatMoney(service.price_cents)}
                        </span>
                        <Button
                          size="default"
                          onClick={() => handleOpenBookingSheet(service)}
                          className="h-11 min-h-11 px-3 rounded-lg font-bold text-xs bg-primary text-primary-foreground cursor-pointer  hover:opacity-90"
                        >
                          Agendar
                        </Button>
                      </div>
                    </div>
                  ))}
                </HorizontalRail>
              ))}

              {/* Gôndola Geral de Agendamentos */}
              <div className="space-y-4 pt-4 border-t border-border">
                

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {services.map((service: any) => (
                    <div
                      key={service.id}
                      className="rounded-lg bg-card border border-border overflow-hidden hover:border-foreground transition-colors duration-200 flex flex-col justify-between group"
                    >
                      <Link
                        to="/agendar/$id"
                        params={{ id: service.id }}
                        className="block cursor-pointer"
                      >
                        <div className="aspect-16/10 relative overflow-hidden bg-muted">
                          {service.image_url ? (
                            <img
                              src={service.image_url}
                              alt={service.title}
                              className="size-full object-cover group-hover:scale-105 transition-transform duration-200"
                              loading="lazy"
                            />
                          ) : (
                            <div className="size-full flex items-center justify-center text-muted-foreground/40">
                              <Storefront size={32} />
                            </div>
                          )}
                          <div className="absolute top-2.5 left-2.5 flex items-center gap-2">
                            <span className="bg-card text-foreground text-xs font-mono font-bold px-2 py-1 rounded-lg border border-border">
                              {service.category || "Geral"}
                            </span>
                            {service.duration_minutes && (
                              <span className="bg-card text-foreground text-xs font-mono font-bold px-2 py-1 rounded-lg border border-border flex items-center gap-1">
                                <Clock size={11} />
                                <span>{service.duration_minutes}m</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-4 space-y-2">
                          {service.stores?.name && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Storefront size={13} className="text-primary" />
                              <span className="font-semibold line-clamp-1">{service.stores.name}</span>
                            </div>
                          )}
                          <h3 className="font-bold text-sm text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                            {service.title}
                          </h3>
                          {service.description && (
                            <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                              {service.description}
                            </p>
                          )}
                        </div>
                      </Link>

                      <div className="p-4 pt-2 border-t border-border flex items-center justify-between">
                        <span className="font-mono font-black text-base text-foreground">
                          {formatMoney(service.price_cents)}
                        </span>
                        <Button
                          size="default"
                          onClick={() => handleOpenBookingSheet(service)}
                          className="h-11 min-h-11 px-4 rounded-lg font-bold text-xs bg-primary text-primary-foreground cursor-pointer  hover:opacity-90"
                        >
                          Agendar
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ── MODO 2: GRADE EXPANDIDA (Grid de 3 Colunas) ── */}
          {viewMode === "grid" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {services.map((service: any) => (
                <div
                  key={service.id}
                  className="rounded-lg bg-card border border-border overflow-hidden hover:border-foreground transition-colors duration-200 flex flex-col justify-between group"
                >
                  <Link
                    to="/agendar/$id"
                    params={{ id: service.id }}
                    className="block cursor-pointer"
                  >
                    {/* Imagem */}
                    <div className="aspect-16/10 relative overflow-hidden bg-muted">
                      {service.image_url ? (
                        <img
                          src={service.image_url}
                          alt={service.title}
                          className="size-full object-cover group-hover:scale-105 transition-transform duration-200"
                          loading="lazy"
                        />
                      ) : (
                        <div className="size-full flex items-center justify-center text-muted-foreground/40">
                          <Storefront size={32} />
                        </div>
                      )}
                      <div className="absolute top-2.5 left-2.5 flex items-center gap-2">
                        <span className="bg-card text-foreground text-xs font-mono font-bold px-2 py-1 rounded-lg border border-border">
                          {service.category || "Geral"}
                        </span>
                        {service.duration_minutes && (
                          <span className="bg-card text-foreground text-xs font-mono font-bold px-2 py-1 rounded-lg border border-border flex items-center gap-1">
                            <Clock size={11} />
                            <span>{service.duration_minutes}m</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Conteúdo */}
                    <div className="p-4 space-y-2">
                      {service.stores?.name && (
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Storefront size={13} className="text-primary" />
                          <span className="font-semibold truncate">{service.stores.name}</span>
                        </div>
                      )}
                      <h3 className="font-bold text-sm sm:text-base text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                        {service.title}
                      </h3>
                      {service.description && (
                        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {service.description}
                        </p>
                      )}
                    </div>
                  </Link>

                  {/* Rodapé */}
                  <div className="p-4 pt-2 border-t border-border/40 flex items-center justify-between">
                    <div>
                      <span className="text-xs text-muted-foreground block">A partir de</span>
                      <span className="font-mono font-black text-lg text-foreground">
                        {formatMoney(service.price_cents)}
                      </span>
                    </div>
                    <Button
                      size="default"
                      onClick={() => handleOpenBookingSheet(service)}
                      className="h-11 min-h-11 px-4 rounded-lg font-bold text-xs bg-primary text-primary-foreground cursor-pointer  hover:opacity-90"
                    >
                      Agendar Horário
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── MODO 3: LISTA COMPACTA (Largura Máxima) ── */}
          {viewMode === "list" && (
            <div className="w-full space-y-3">
              {services.map((service: any) => (
                <div
                  key={service.id}
                  className="group relative overflow-hidden rounded-lg border border-border/60 bg-card min-h-34 pl-32 sm:pl-44 p-4 sm:p-4 hover:border-foreground/30 transition-colors duration-200 flex items-center justify-between gap-4 sm:gap-4 w-full"
                >
                  <Link
                    to="/agendar/$id"
                    params={{ id: service.id }}
                    className="absolute inset-y-0 left-0 w-32 sm:w-44 overflow-hidden rounded-l-lg bg-muted border-r border-border/40"
                  >
                    {service.image_url ? (
                      <img
                        src={service.image_url}
                        alt={service.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted-foreground/40">
                        <Storefront size={28} />
                      </div>
                    )}
                  </Link>

                  <Link
                    to="/agendar/$id"
                    params={{ id: service.id }}
                    className="min-w-0 flex-1 space-y-2 pl-1 block"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="outline" className="text-xs font-mono font-bold uppercase px-2 py-1 rounded-md">
                        {service.category || "Geral"}
                      </Badge>
                      {service.duration_minutes && (
                        <span className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                          <Clock size={12} />
                          <span>{service.duration_minutes} min</span>
                        </span>
                      )}
                      {service.stores?.name && (
                        <span className="text-xs text-muted-foreground font-medium truncate">
                          • {service.stores.name}
                        </span>
                      )}
                    </div>

                    <h3 className="font-bold text-sm sm:text-base text-foreground leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                      {service.title}
                    </h3>

                    {service.description && (
                      <p className="text-xs text-muted-foreground line-clamp-1 leading-relaxed hidden sm:block">
                        {service.description}
                      </p>
                    )}
                  </Link>

                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 sm:gap-4 shrink-0">
                    <span className="font-mono font-black text-base sm:text-lg text-foreground">
                      {formatMoney(service.price_cents)}
                    </span>
                    <Button
                      size="sm"
                      onClick={(e) => handleOpenBookingSheet(service, e)}
                      className="h-9 px-4 rounded-lg font-bold text-xs bg-primary text-primary-foreground shrink-0 cursor-pointer hover:opacity-90  min-h-11 sm:min-h-0"
                    >
                      Agendar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ── SHEET LATERAL DE AGENDAMENTO RÁPIDO (Desktop e Mobile Drawer) ── */}
      <Sheet open={!!selectedService} onOpenChange={(open) => !open && setSelectedService(null)}>
        <SheetContent side="right" size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl p-0 flex flex-col justify-between overscroll-contain bg-card">
          <div className="p-6 overflow-y-auto space-y-6 flex-1">
            <SheetHeader className="text-left space-y-1">
              <SheetTitle className="text-lg font-bold text-foreground flex items-center gap-2">
                <CalendarDots size={20} className="text-primary" />
                <span>Reservar Horário</span>
              </SheetTitle>
              {selectedService && (
                <SheetDescription className="text-xs text-muted-foreground">
                  {selectedService.title} • {formatMoney(selectedService.price_cents)} ({selectedService.duration_minutes || 60} min)
                </SheetDescription>
              )}
            </SheetHeader>

            {isSuccess ? (
              <div className="py-12 text-center space-y-4">
                <div className="size-16 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle size={36} weight="bold" />
                </div>
                <h3 className="text-lg font-bold text-foreground">Agendamento Confirmado!</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                  Seu horário para <strong>{selectedService?.title}</strong> foi agendado para dia{" "}
                  <strong>{selectedDate}</strong> às <strong>{selectedSlot ? new Date(selectedSlot).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "horário comercial"}</strong>.
                </p>
                <div className="pt-4 flex flex-col gap-2">
                  <Button asChild className="rounded-lg font-bold text-xs h-10 min-h-11 sm:min-h-0">
                    <Link to="/conta/agendamentos">Ver Meus Agendamentos</Link>
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setSelectedService(null)}
                    className="rounded-lg font-bold text-xs h-10 min-h-11 sm:min-h-0"
                  >
                    Fechar
                  </Button>
                </div>
              </div>
            ) : (
              selectedService && (
                <form id="quick-booking-form" onSubmit={handleSubmitBooking} className="space-y-5">
                  {/* 1. Escolha do Dia */}
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-foreground">1. Escolha a Data</Label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                      {nextDays.map((day) => {
                        const isSelected = selectedDate === day.iso;
                        return (
                          <button
                            key={day.iso}
                            type="button"
                            onClick={() => {
                              setSelectedDate(day.iso);
                              setSelectedSlot(null);
                            }}
                            className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                              "min-h-11 p-2 rounded-lg text-center border transition-colors duration-200 cursor-pointer flex flex-col items-center justify-center",
                              isSelected
                                ? "bg-foreground text-background border-foreground font-semibold"
                                : "bg-muted/30 border-border/50 text-muted-foreground hover:bg-muted"
                            )}
                          >
                            <span className="text-xs font-mono tracking-wider">{day.weekday}</span>
                            <span className="text-sm font-semibold mt-1">{day.dayNum}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Horários Disponíveis */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-foreground">2. Horário Disponível</Label>
                      <span className="text-xs text-muted-foreground font-mono">
                        {slots.length} horários
                      </span>
                    </div>

                    {isLoadingSlots ? (
                      <div className="flex items-center justify-center py-6">
                        <CircleNotch size={24} className="animate-spin motion-reduce:animate-none text-muted-foreground" />
                      </div>
                    ) : slots.length === 0 ? (
                      <div className="p-4 rounded-lg bg-muted/40 text-center text-xs text-muted-foreground">
                        Nenhum horário disponível para esta data. Selecione outro dia.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                        {slots.map((slotIso: string) => {
                          const timeStr = new Date(slotIso).toLocaleTimeString("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          });
                          const isSelected = selectedSlot === slotIso;

                          return (
                            <button
                              key={slotIso}
                              type="button"
                              onClick={() => setSelectedSlot(slotIso)}
                              className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
                                "h-9 rounded-lg text-xs font-mono font-bold border transition-colors duration-200 cursor-pointer flex items-center justify-center min-h-11 sm:min-h-0",
                                isSelected
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-card border-border/60 hover:bg-muted text-foreground"
                              )}
                            >
                              {timeStr}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 3. Pacotes de Sessões Ativos */}
                  {activePasses && activePasses.length > 0 && (
                    <div className="p-4 rounded-lg bg-primary/5 border border-primary/20 space-y-2">
                      <span className="text-xs font-bold text-primary flex items-center gap-2">
                        <Ticket size={15} weight="bold" />
                        Usar Crédito de Pacote
                      </span>
                      {activePasses.map((pass: any) => (
                        <label
                          key={pass.id}
                          className="flex items-center gap-2 text-xs text-foreground cursor-pointer"
                        >
                          <input
                            type="radio"
                            name="service_pass_quick"
                            checked={selectedPassId === pass.id}
                            onChange={() => setSelectedPassId(pass.id)}
                            className="text-primary"
                          />
                          <span>
                            {pass.service_packages?.title} ({pass.remaining_credits} créditos restantes)
                          </span>
                        </label>
                      ))}
                    </div>
                  )}

                  {/* 4. Dados Pessoais */}
                  <div className="space-y-3 pt-2">
                    <Label className="text-xs font-bold text-foreground">3. Seus Dados de Contato</Label>
                    <div className="space-y-2">
                      <div className="relative">
                        <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Seu nome completo"
                          value={guestName}
                          onChange={(e) => setGuestName(e.target.value)}
                          className="pl-9 h-10 rounded-lg text-base sm:text-xs"
                          required
                        />
                      </div>
                      <div className="relative">
                        <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="WhatsApp (ex: 49 99999-9999)"
                          value={guestPhone}
                          onChange={(e) => setGuestPhone(e.target.value)}
                          className="pl-9 h-10 rounded-lg text-base sm:text-xs"
                          required
                        />
                      </div>
                      <Textarea
                        placeholder="Observações ou preferências para o profissional (opcional)"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="rounded-lg text-base sm:text-xs min-h-16 resize-none"
                      />
                    </div>
                  </div>

                  {(() => {
                    const allowed: Array<"in_store" | "at_home" | "online"> =
                      Array.isArray(selectedService.allowed_modalities) &&
                      selectedService.allowed_modalities.length > 0
                        ? selectedService.allowed_modalities
                        : [selectedService.modality || "in_store"];
                    if (allowed.length <= 1 && selectedModality !== "at_home") return null;
                    return (
                      <div className="space-y-3 pt-2 border-t border-border/60">
                        {allowed.length > 1 && (
                          <div className="flex flex-wrap gap-2">
                            {allowed.map((mod) => (
                              <button
                                key={mod}
                                type="button"
                                onClick={() => {
                                  setSelectedModality(mod);
                                  setSelectedSlot(null);
                                }}
                                className={cn(
                                  "min-h-11 px-3 rounded-lg border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  selectedModality === mod
                                    ? "border-primary bg-primary/10 text-primary"
                                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                                )}
                              >
                                {mod === "at_home" ? "A Domicílio" : mod === "online" ? "Online" : "Na Loja"}
                              </button>
                            ))}
                          </div>
                        )}
                        {selectedModality === "at_home" && (
                          <div className="space-y-2">
                            <Input
                              required
                              placeholder="Endereço do atendimento (rua e número)"
                              value={serviceAddressStreet}
                              onChange={(e) => setServiceAddressStreet(e.target.value)}
                              className="h-11 min-h-11 rounded-lg text-base sm:text-xs"
                            />
                            <Input
                              placeholder="Bairro"
                              value={serviceAddressNeighborhood}
                              onChange={(e) => setServiceAddressNeighborhood(e.target.value)}
                              className="h-11 min-h-11 rounded-lg text-base sm:text-xs"
                            />
                            {Number(selectedService.travel_fee_cents || 0) > 0 && (
                              <p className="text-xs text-muted-foreground font-mono">
                                Taxa base de deslocamento: +{formatMoney(Number(selectedService.travel_fee_cents))}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </form>
              )
            )}
          </div>

          {!isSuccess && selectedService && (
            <div className="p-4 border-t border-border/60 bg-background flex items-center justify-between gap-3">
              <div>
                <span className="text-xs text-muted-foreground font-semibold block">Total</span>
                <span className="text-base font-black font-mono text-foreground">
                  {selectedPassId ? "1 Crédito (Pacote)" : formatMoney(selectedService.price_cents)}
                </span>
              </div>
              <Button
                type="submit"
                form="quick-booking-form"
                disabled={appointmentMutation.isPending}
                className="h-11 px-6 rounded-lg font-bold text-xs bg-primary text-primary-foreground cursor-pointer "
              >
                {appointmentMutation.isPending ? (
                  <CircleNotch size={16} className="animate-spin motion-reduce:animate-none" />
                ) : (
                  "Confirmar Agendamento"
                )}
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
