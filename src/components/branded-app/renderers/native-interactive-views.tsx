/**
 * native-interactive-views.tsx — Renderizadores Nativos Interativos do App Próprio.
 * Inclui calendário de agendamento, formulário de contato inline, captura VIP/newsletter,
 * mapa e rotas, horários de funcionamento, comanda/reserva de mesa, carteira do viajante,
 * cabeçalho de reputação honesta (B.33) e slider real de hospedagens.
 * Zero acoplamento com OmniEditor / OmniPageRenderer. Zero hex hardcoded.
 */

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Bed,
  CalendarDots,
  CheckCircle,
  Clock,
  EnvelopeSimple,
  MapPin,
  NavigationArrow,
  PaperPlaneTilt,
  ShieldCheck,
  Star,
  Ticket,
  Users,
  WhatsappLogo,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/money";
import { submitContactMessage } from "@/services/contact.functions";
import { cn } from "@/lib/utils";
import type {
  BrandedAppCustomCard,
  BrandedAppRuntimeBundleDTO,
  BrandedAppSectionDTO,
} from "@/types/branded-app";

export interface NativeInteractiveViewProps {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  surfaceBox: string;
  cards: BrandedAppCustomCard[];
  onTriggerDefault: () => void;
  onOpenQuote?: (destination?: string, prefill?: any) => void;
  onNavigateTab?: (tabId: string) => void;
  onOpenDirectChat?: () => void;
  onBookService?: (service: any) => void;
}

export function renderNativeInteractiveView({
  section,
  bundle,
  surfaceBox,
  cards,
  onTriggerDefault,
  onOpenQuote,
  onNavigateTab,
  onOpenDirectChat,
  onBookService,
}: NativeInteractiveViewProps): React.ReactNode | null {
  const type = section.section_type;
  const cfg = section.config || {};

  // 1. BOOKING CALENDAR (seletor interativo de próximos dias + horários + serviço)
  if (type === "booking_calendar") {
    return (
      <InteractiveBookingCalendar
        section={section}
        bundle={bundle}
        surfaceBox={surfaceBox}
        onBookService={onBookService}
        onOpenDirectChat={onOpenDirectChat}
      />
    );
  }

  // 2. CONTACT FORM INLINE REAL
  if (type === "contact_form") {
    return (
      <InlineContactForm
        section={section}
        bundle={bundle}
        surfaceBox={surfaceBox}
        onOpenDirectChat={onOpenDirectChat}
      />
    );
  }

  // 3. NEWSLETTER / VIP CLUB CAPTURE REAL
  if (type === "newsletter_capture") {
    return <InlineNewsletterCapture section={section} surfaceBox={surfaceBox} storeId={bundle.store.id} />;
  }

  // 4. LOCATION MAP CARD (endereço estruturado + botão Google Maps + Rota)
  if (type === "location_map_card") {
    const addressLine = [bundle.store.address, bundle.store.city, bundle.store.state]
      .filter(Boolean)
      .join(" · ");
    const mapsQuery = encodeURIComponent(addressLine || bundle.store.name);
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;

    return (
      <section
        aria-label={section.title || "Localização"}
        data-native-widget="location_map_card"
        data-app-surface="card"
        className={cn(surfaceBox, "space-y-4")}
      >
        <div className="flex items-start gap-3">
          <div className="size-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <MapPin className="size-5" weight="fill" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-extrabold text-foreground">
              {section.title || "Como Chegar"}
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed break-words">
              {addressLine || cfg.subtitle || "Consulte o endereço completo na aba Empresa."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            asChild
            variant="default"
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
              <NavigationArrow className="size-4" weight="bold" />
              <span>{cfg.ctaLabel || "Abrir no Mapa"}</span>
            </a>
          </Button>
          {onOpenDirectChat && (
            <Button
              type="button"
              variant="outline"
              onClick={onOpenDirectChat}
              className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <WhatsappLogo className="size-4 text-primary" weight="bold" />
              <span>Falar com a unidade</span>
            </Button>
          )}
        </div>
      </section>
    );
  }

  // 5. RESTAURANT HOURS & DELIVERY INFO
  if (type === "restaurant_hours_delivery") {
    const storeSettings = ((bundle.store as any)?.settings || {}) as Record<string, any>;
    const derivedCards: Array<{ id: string; title: string; subtitle?: string | null }> = [];
    const rawHours = storeSettings.business_hours || storeSettings.opening_hours;
    if (typeof rawHours === "string" && rawHours.trim()) {
      derivedCards.push({ id: "hr-hours", title: "Horário de Funcionamento", subtitle: rawHours.trim() });
    }
    const deliveryParts: string[] = [];
    if (typeof storeSettings.delivery_time_label === "string" && storeSettings.delivery_time_label.trim()) {
      deliveryParts.push(`Tempo médio: ${storeSettings.delivery_time_label.trim()}`);
    }
    if (typeof storeSettings.delivery_fee_cents === "number") {
      deliveryParts.push(
        storeSettings.delivery_fee_cents === 0
          ? "Entrega grátis"
          : `Taxa a partir de R$ ${(storeSettings.delivery_fee_cents / 100).toFixed(2).replace(".", ",")}`,
      );
    }
    if (storeSettings.pickup_enabled === true) {
      deliveryParts.push("Retirada no local disponível");
    }
    if (deliveryParts.length > 0) {
      derivedCards.push({ id: "hr-delivery", title: "Entrega & Retirada", subtitle: deliveryParts.join(" · ") });
    }

    const scheduleCards = cards.length > 0 ? cards : derivedCards;
    if (scheduleCards.length === 0) return null;
    return (
      <section
        aria-label={section.title || "Horários e Entrega"}
        data-native-widget="restaurant_hours_delivery"
        data-app-surface="card"
        className={cn(surfaceBox, "space-y-3")}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="size-5 text-primary shrink-0" weight="bold" />
            <h2 className="text-base font-extrabold text-foreground">
              {section.title || "Horários & Entrega"}
            </h2>
          </div>
          <Badge variant="secondary" className="text-2xs font-bold">
            Canal Oficial
          </Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {scheduleCards.map((item, idx) => (
            <div key={item.id || idx} className="rounded-xl bg-muted/40 p-3 space-y-1">
              <p className="text-xs font-bold text-foreground">{item.title}</p>
              {item.subtitle && (
                <p className="text-xs text-muted-foreground leading-relaxed">{item.subtitle}</p>
              )}
            </div>
          ))}
        </div>
      </section>
    );
  }

  // 6A. TABLE ORDER COMANDA (identificação de mesa + acesso direto ao cardápio da sessão)
  if (type === "table_order_comanda") {
    return (
      <TableComandaWidget
        section={section}
        storeId={bundle.store.id}
        surfaceBox={surfaceBox}
        onTriggerDefault={onTriggerDefault}
      />
    );
  }

  // 6B. TABLE BOOKING CARD (reserva de mesa com data, horário, pessoas e envio real BFF)
  if (type === "table_booking_card") {
    return (
      <TableBookingWidget
        section={section}
        bundle={bundle}
        surfaceBox={surfaceBox}
        onOpenDirectChat={onOpenDirectChat}
      />
    );
  }

  // 7. CUSTOMER TRAVEL PORTAL (Carteira do Viajante com 4 atalhos reais)
  if (type === "customer_travel_portal") {
    const portalTab = bundle.appConfig.navigation_tabs.find((t) => t.kind === "client_portal");
    const openPortal = () => {
      if (portalTab && onNavigateTab) {
        onNavigateTab(portalTab.id);
      } else {
        onTriggerDefault();
      }
    };

    return (
      <section
        aria-label={section.title || "Carteira do Viajante"}
        data-native-widget="customer_travel_portal"
        data-app-surface="card"
        className={cn(surfaceBox, "space-y-4")}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-11 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
              <Ticket className="size-5" weight="bold" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-foreground truncate">
                {section.title || "Vouchers & Embarque"}
              </h2>
              <p className="text-xs text-muted-foreground truncate">
                {cfg.subtitle || "Acesse seus bilhetes, roteiros e documentos oficiais"}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={openPortal}
            className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-1 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{cfg.ctaLabel || "Abrir"}</span>
            <ArrowRight className="size-4" weight="bold" />
          </Button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {["Vouchers", "Roteiro", "Documentos", "Financeiro"].map((label) => (
            <button
              key={label}
              type="button"
              onClick={openPortal}
              className="h-11 min-h-11 rounded-xl border border-border bg-background hover:border-primary/50 px-3 text-xs font-semibold text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    );
  }

  // 8. REPUTATION SCORE HEADER (100% honesto B.33 — usa reviews reais ou selo verificado)
  if (type === "reputation_score_header") {
    const reviews = bundle.reviews || [];
    const rated = reviews.filter((r: any) => typeof r?.rating === "number" && r.rating > 0);
    const avg =
      rated.length > 0
        ? (rated.reduce((acc: number, r: any) => acc + Number(r.rating), 0) / rated.length).toFixed(1)
        : null;

    return (
      <section
        aria-label={section.title || "Credibilidade Oficial"}
        data-native-widget="reputation_score_header"
        data-app-surface="card"
        className={cn(surfaceBox, "flex items-center justify-between gap-4 flex-wrap")}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="size-6" weight="fill" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-foreground truncate">
              {section.title || bundle.store.name}
            </h2>
            <p className="text-xs text-muted-foreground">
              {avg
                ? `Média real de ${rated.length} avaliações verificadas`
                : cfg.subtitle || "Empresa verificada — canal oficial no aplicativo"}
            </p>
          </div>
        </div>
        {avg ? (
          <div className="flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-primary font-extrabold font-mono text-sm">
            <Star className="size-4" weight="fill" />
            <span>{avg}</span>
          </div>
        ) : (
          <Badge variant="secondary" className="text-xs font-bold">
            Verificado
          </Badge>
        )}
      </section>
    );
  }

  // 9. TRAVEL HOTEL SLIDER REAL (consome tourismItems reais ou cards configurados)
  if (type === "travel_hotel_slider") {
    const hotelItems =
      cards.length > 0
        ? cards.map((c, idx) => ({
            id: c.id || `htl-${idx}`,
            title: c.title,
            subtitle: c.subtitle || "",
            imageUrl: c.imageUrl || null,
            priceLabel: c.priceLabel || null,
            tag: c.tag || "Hospedagem",
          }))
        : (bundle.tourismItems || []).slice(0, section.items_limit || 8).map((item: any, idx: number) => ({
            id: String(item.id || `tr-${idx}`),
            title: String(item.title || "Hospedagem"),
            subtitle: String(item.destination || item.subtitle || ""),
            imageUrl: item.cover_image_url || item.image_url || null,
            priceLabel:
              Number(item.price_cents || item.price_min_cents || 0) > 0
                ? formatMoney(Number(item.price_cents || item.price_min_cents))
                : null,
            tag: String(item.category || "Hospedagem"),
          }));

    if (hotelItems.length === 0) return null;

    return (
      <section aria-label={section.title || "Hospedagens"} data-native-widget="travel_hotel_slider" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-extrabold text-foreground tracking-tight">
              {section.title || "Hotéis & Resorts"}
            </h2>
            {cfg.subtitle && <p className="text-xs text-muted-foreground">{cfg.subtitle}</p>}
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenQuote?.(section.title || "Hospedagens")}
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {cfg.ctaLabel || "Cotar"}
          </Button>
        </div>

        <div className="flex items-stretch gap-3 overflow-x-auto scroll-area-carousel no-scrollbar pb-1 snap-x">
          {hotelItems.map((htl) => (
            <article
              key={htl.id}
              data-app-surface="card"
              className="min-w-64 max-w-72 snap-start shrink-0 rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between"
            >
              <div>
                {htl.imageUrl ? (
                  <div className="aspect-4/3 w-full bg-muted overflow-hidden">
                    <img src={htl.imageUrl} alt={htl.title} loading="lazy" className="size-full object-cover" />
                  </div>
                ) : (
                  <div className="aspect-4/3 w-full bg-primary/10 flex items-center justify-center text-primary">
                    <Bed className="size-8" weight="duotone" />
                  </div>
                )}
                <div className="p-4 space-y-1">
                  <Badge variant="secondary" className="text-2xs font-bold">
                    {htl.tag}
                  </Badge>
                  <h3 className="text-sm font-extrabold text-foreground line-clamp-2">{htl.title}</h3>
                  {htl.subtitle && (
                    <p className="text-xs text-muted-foreground truncate">{htl.subtitle}</p>
                  )}
                </div>
              </div>
              <div className="px-4 pb-4 pt-2 flex items-center justify-between gap-2 border-t border-border/50">
                {htl.priceLabel ? (
                  <span className="text-sm font-extrabold font-mono text-primary">
                    {htl.priceLabel}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">Sob consulta</span>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => onOpenQuote?.(htl.title)}
                  className="h-11 min-h-11 px-3 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Cotar
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>
    );
  }

  return null;
}

function InteractiveBookingCalendar({
  section,
  bundle,
  surfaceBox,
  onBookService,
  onOpenDirectChat,
}: {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  surfaceBox: string;
  onBookService?: (service: any) => void;
  onOpenDirectChat?: () => void;
}) {
  const days = useMemo(() => {
    const out: Array<{ iso: string; dayLabel: string; num: string }> = [];
    const week = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    const base = new Date();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(base.getTime() + i * 86400000);
      out.push({
        iso: d.toISOString().slice(0, 10),
        dayLabel: i === 0 ? "Hoje" : week[d.getDay()],
        num: String(d.getDate()).padStart(2, "0"),
      });
    }
    return out;
  }, []);

  const configuredSlots = Array.isArray((section.config as any)?.slots)
    ? ((section.config as any).slots as unknown[])
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .slice(0, 12)
    : [];
  const [selectedDay, setSelectedDay] = useState(days[0]?.iso || "");
  const [selectedSlot, setSelectedSlot] = useState(configuredSlots[0] || "");
  const primaryService = bundle.services?.[0] || null;

  return (
    <section
      aria-label={section.title || "Agendamento Online"}
      data-native-widget="booking_calendar"
      data-app-surface="card"
      className={cn(surfaceBox, "space-y-4")}
    >
      <div className="flex items-center gap-3">
        <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <CalendarDots className="size-5" weight="bold" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-foreground">
            {section.title || "Agende seu Horário"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {section.config?.subtitle || "Selecione a data desejada e confira horários reais disponíveis"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
        {days.map((d) => {
          const active = selectedDay === d.iso;
          return (
            <button
              key={d.iso}
              type="button"
              onClick={() => setSelectedDay(d.iso)}
              className={cn(
                "min-w-14 h-14 rounded-xl border flex flex-col items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:border-primary/40",
              )}
            >
              <span className="text-2xs font-semibold uppercase">{d.dayLabel}</span>
              <span className="text-sm font-extrabold font-mono">{d.num}</span>
            </button>
          );
        })}
      </div>

      {configuredSlots.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {configuredSlots.map((slot) => {
            const active = selectedSlot === slot;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => setSelectedSlot(slot)}
                className={cn(
                  "h-11 min-h-11 px-4 rounded-xl border text-xs font-mono font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-background text-foreground hover:border-primary/40",
                )}
              >
                {slot}
              </button>
            );
          })}
        </div>
      )}

      <Button
        type="button"
        variant="secondary"
        disabled={!(primaryService && onBookService) && !onOpenDirectChat}
        onClick={() => {
          if (primaryService && onBookService) {
            onBookService({
              ...primaryService,
              preferredDate: selectedDay || undefined,
              preferredSlot: selectedSlot || undefined,
            });
          } else if (onOpenDirectChat) {
            onOpenDirectChat();
          }
        }}
        className="h-11 min-h-11 w-full rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <span>
          {!(primaryService && onBookService) && !onOpenDirectChat
            ? "Agenda indisponível no momento"
            : section.config?.ctaLabel || (selectedSlot ? `Ver agenda (${selectedSlot})` : "Consultar horários disponíveis")}
        </span>
        <ArrowRight className="size-4" weight="bold" />
      </Button>
    </section>
  );
}

function InlineContactForm({
  section,
  bundle,
  surfaceBox,
  onOpenDirectChat,
}: {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  surfaceBox: string;
  onOpenDirectChat?: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<{ code: string; path: string | null } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (name.trim().length < 2 || !email.includes("@")) {
      toast.error("Informe seu nome e um e-mail válido.");
      return;
    }
    if (message.trim().length < 5) {
      toast.error("Descreva brevemente como podemos ajudar (mínimo 5 caracteres).");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await submitContactMessage({
        data: {
          storeId: bundle.store.id,
          sourceTag: "branded_app_contact",
          intent: "support",
          createSupportTicket: section.config?.createSupportTicket !== false,
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          subject: `App (${bundle.store.name}) — ${section.title || "Contato"}`,
          message: message.trim(),
        },
      });
      if (res?.ticket_code) {
        setCreatedTicket({ code: res.ticket_code, path: res.tracking_path || null });
      }
      setSent(true);
      toast.success(
        res?.ticket_code
          ? `Chamado ${res.ticket_code} aberto para ${bundle.store.name}!`
          : `Mensagem registrada para ${bundle.store.name}!`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar mensagem. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      aria-label={section.title || "Fale Conosco"}
      data-native-widget="contact_form"
      data-app-surface="card"
      className={cn(surfaceBox, "space-y-4")}
    >
      <div className="space-y-1">
        <h2 className="text-base font-extrabold text-foreground">
          {section.title || "Fale Conosco"}
        </h2>
        <p className="text-xs text-muted-foreground">
          {section.config?.subtitle || "Envie sua dúvida e receba retorno rápido da nossa equipe."}
        </p>
      </div>

      {sent ? (
        <div className="rounded-xl bg-primary/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle className="size-5 text-primary shrink-0" weight="fill" />
            <div className="text-xs text-foreground space-y-0.5">
              <p className="font-bold">
                {createdTicket
                  ? `Chamado aberto — ${createdTicket.code}`
                  : "Mensagem registrada!"}
              </p>
              <p className="text-muted-foreground">
                {createdTicket
                  ? "Acompanhe o andamento da sua solicitação pelo protocolo."
                  : "Nossa equipe retornará em breve."}
              </p>
              {createdTicket?.path && (
                <a
                  href={createdTicket.path}
                  className="inline-block font-semibold text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                >
                  Acompanhar chamado
                </a>
              )}
            </div>
          </div>
          {onOpenDirectChat && (
            <Button
              type="button"
              variant="outline"
              onClick={onOpenDirectChat}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Chat Direto
            </Button>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome"
              aria-label="Seu nome"
              disabled={isSubmitting}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Seu e-mail"
              aria-label="Seu e-mail"
              disabled={isSubmitting}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
          </div>
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="WhatsApp (opcional)"
            aria-label="WhatsApp opcional"
            disabled={isSubmitting}
            className="h-11 min-h-11 rounded-xl text-xs bg-background"
          />
          <Textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Como podemos ajudar?"
            aria-label="Mensagem"
            disabled={isSubmitting}
            rows={2}
            className="rounded-xl text-xs bg-background resize-none"
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={isSubmitting}
            className="h-11 min-h-11 w-full sm:w-auto px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            <PaperPlaneTilt className="size-4" weight="bold" />
            <span>{isSubmitting ? "Enviando..." : section.config?.ctaLabel || "Enviar Mensagem"}</span>
          </Button>
        </form>
      )}
    </section>
  );
}

function InlineNewsletterCapture({
  section,
  surfaceBox,
  storeId,
}: {
  section: BrandedAppSectionDTO;
  surfaceBox: string;
  storeId: string;
}) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [joined, setJoined] = useState(false);

  return (
    <section
      aria-label={section.title || "Lista VIP"}
      data-native-widget="newsletter_capture"
      data-app-surface="card"
      className={cn(surfaceBox, "space-y-3")}
    >
      <div className="flex items-center gap-3">
        <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <EnvelopeSimple className="size-5" weight="bold" />
        </div>
        <div>
          <h2 className="text-base font-extrabold text-foreground">
            {section.title || "Receba Novidades e Ofertas"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {section.config?.subtitle || "Cadastre-se para receber condições exclusivas em primeira mão."}
          </p>
        </div>
      </div>

      {joined ? (
        <div className="rounded-xl bg-primary/10 p-3 flex items-center gap-2 text-xs font-semibold text-foreground">
          <CheckCircle className="size-4 text-primary shrink-0" weight="fill" />
          <span>Cadastro confirmado na lista VIP!</span>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (isSubmitting) return;
            const cleanEmail = email.trim();
            if (!cleanEmail.includes("@")) {
              toast.error("Informe um e-mail válido.");
              return;
            }
            if (!consent) {
              toast.error("Confirme o consentimento para receber novidades.");
              return;
            }
            setIsSubmitting(true);
            try {
              await submitContactMessage({
                data: {
                  storeId,
                  sourceTag: "branded_app_newsletter",
                  name: "Inscrito Lista VIP",
                  email: cleanEmail,
                  subject: `Lista VIP / Newsletter — ${section.title || "Aplicativo"}`,
                  message: "Consentimento explícito de inscrição na lista VIP via aplicativo.",
                },
              });
              setJoined(true);
              toast.success("Inscrição registrada com sucesso!");
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Erro ao registrar inscrição.");
            } finally {
              setIsSubmitting(false);
            }
          }}
          className="space-y-2"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Seu melhor e-mail"
              aria-label="E-mail para novidades"
              disabled={isSubmitting}
              className="h-11 min-h-11 flex-1 rounded-xl text-xs bg-background"
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={isSubmitting}
              className="h-11 min-h-11 px-5 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              {isSubmitting ? "Registrando..." : section.config?.ctaLabel || "Inscrever-se"}
            </Button>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="size-4 accent-primary rounded"
            />
            <span>Concordo em receber ofertas e novidades por e-mail.</span>
          </label>
        </form>
      )}
    </section>
  );
}

function TableComandaWidget({
  section,
  storeId,
  surfaceBox,
  onTriggerDefault,
}: {
  section: BrandedAppSectionDTO;
  storeId: string;
  surfaceBox: string;
  onTriggerDefault: () => void;
}) {
  const storageKey = `waesy_app_table_${storeId}`;
  const [tableNumber, setTableNumber] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.sessionStorage.getItem(storageKey) || "";
    } catch {
      return "";
    }
  });
  const [activeTable, setActiveTable] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return window.sessionStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });

  const handleOpenTable = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tableNumber.trim();
    if (!cleaned) {
      toast.error("Informe o número da mesa.");
      return;
    }
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(storageKey, cleaned);
      } catch {
        // Ignora erro de storage
      }
    }
    setActiveTable(cleaned);
    toast.success(`Mesa ${cleaned} vinculada à sua sessão.`);
    onTriggerDefault();
  };

  return (
    <section
      aria-label={section.title || "Pedido na Mesa"}
      data-native-widget="table_order_comanda"
      data-app-surface="card"
      className={cn(surfaceBox, "space-y-3")}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Ticket className="size-5" weight="bold" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-foreground truncate">
              {section.title || "Pedido na Mesa / Comanda"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {section.config?.subtitle || "Informe o número da sua mesa para abrir a comanda no cardápio"}
            </p>
          </div>
        </div>
        {activeTable && (
          <Badge variant="secondary" className="text-xs font-mono font-bold shrink-0">
            Mesa {activeTable}
          </Badge>
        )}
      </div>

      <form onSubmit={handleOpenTable} className="flex items-center gap-2">
        <Input
          value={tableNumber}
          onChange={(e) => setTableNumber(e.target.value)}
          placeholder="Nº da mesa (ex: 12)"
          aria-label="Número da mesa"
          className="h-11 min-h-11 flex-1 rounded-xl text-xs bg-background"
        />
        <Button
          type="submit"
          variant="secondary"
          className="h-11 min-h-11 px-4 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {section.config?.ctaLabel || "Abrir Comanda"}
        </Button>
      </form>
    </section>
  );
}

function TableBookingWidget({
  section,
  bundle,
  surfaceBox,
  onOpenDirectChat,
}: {
  section: BrandedAppSectionDTO;
  bundle: BrandedAppRuntimeBundleDTO;
  surfaceBox: string;
  onOpenDirectChat?: () => void;
}) {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("19:30");
  const [guests, setGuests] = useState("2");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleReserve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!date.trim() || guestName.trim().length < 2 || !guestEmail.includes("@")) {
      toast.error("Informe data, nome completo e e-mail válido para solicitar a reserva.");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await submitContactMessage({
        data: {
          storeId: bundle.store.id,
          sourceTag: "branded_app_table_booking",
          name: guestName.trim(),
          email: guestEmail.trim(),
          subject: `Reserva de Mesa — ${bundle.store.name} (${guests} pessoas)`,
          message: `Solicitação de reserva para ${guests} pessoa(s) em ${date} às ${time}.`,
        },
      });
      if (!res?.success) {
        toast.error(res?.message || "Não foi possível registrar a reserva.");
        return;
      }
      setSubmitted(true);
      toast.success("Solicitação de reserva registrada!");
    } catch {
      toast.error("Falha ao enviar solicitação de reserva.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      aria-label={section.title || "Reservar Mesa"}
      data-native-widget="table_booking_card"
      data-app-surface="card"
      className={cn(surfaceBox, "space-y-3")}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Users className="size-5" weight="bold" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-foreground truncate">
              {section.title || "Reservar Mesa"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {section.config?.subtitle || "Escolha data, horário e quantidade de pessoas"}
            </p>
          </div>
        </div>
        {onOpenDirectChat && (
          <Button
            type="button"
            variant="ghost"
            onClick={onOpenDirectChat}
            className="h-11 min-h-11 px-3 rounded-xl text-xs font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Chat
          </Button>
        )}
      </div>

      {submitted ? (
        <div className="rounded-xl bg-primary/10 p-4 flex items-center gap-3">
          <CheckCircle className="size-5 text-primary shrink-0" weight="fill" />
          <p className="text-xs font-semibold text-foreground">
            Solicitação enviada para {guests} pessoa(s) em {date} às {time}. Aguarde confirmação de {bundle.store.name}.
          </p>
        </div>
      ) : (
        <form onSubmit={handleReserve} className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Data da reserva"
              disabled={isSubmitting}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
            <Input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label="Horário da reserva"
              disabled={isSubmitting}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
            <Input
              type="number"
              min={1}
              max={30}
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
              aria-label="Quantidade de pessoas"
              placeholder="Pessoas"
              disabled={isSubmitting}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Input
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Seu nome"
              aria-label="Nome para reserva"
              disabled={isSubmitting}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
            <Input
              type="email"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
              placeholder="Seu e-mail"
              aria-label="E-mail para confirmação"
              disabled={isSubmitting}
              className="h-11 min-h-11 rounded-xl text-xs bg-background"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            disabled={isSubmitting}
            className="h-11 min-h-11 w-full rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {isSubmitting ? "Enviando reserva..." : section.config?.ctaLabel || "Solicitar Reserva"}
          </Button>
        </form>
      )}
    </section>
  );
}
