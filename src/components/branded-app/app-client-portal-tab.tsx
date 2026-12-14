import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppContextualAuthCard } from "@/components/branded-app/app-contextual-auth-card";
import {
  ShoppingBag,
  CalendarCheck,
  AirplaneTilt,
  Ticket,
  FileText,
  CreditCard,
  Copy,
  CheckCircle,
  Upload,
  LockKey,
  ArrowRight,
  QrCode,
  SignOut,
  WhatsappLogo,
  ChatCircleDots,
  Lifebuoy,
  CaretRight,
  ArrowLeft,
  UserCircle,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ImageUpload } from "@/components/ui/image-upload";
import { EmptyState } from "@/components/state/states";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getClientStorePortalSummaryFn,
  unlockClientStorePortalByCodeFn,
} from "@/services/branded-app.functions";
import { submitInstallmentProof } from "@/services/receivables.functions";
import { checkGiftCardBalance, claimGiftCard } from "@/services/giftcard.functions";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/datetime";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { AppClientPortalTicketsView } from "@/components/branded-app/app-client-portal-chat-and-tickets";
import { AppProfileDocumentsView } from "@/components/branded-app/app-profile-documents-view";
import {
  resolveBrandedAppNicheTaxonomy,
  type PortalModuleKey,
} from "@/lib/branded-app-niche-taxonomy";
import { cn } from "@/lib/utils";
import type { BrandedAppRuntimeBundleDTO, BrandedAppTemplateId } from "@/types/branded-app";
import {
  TripPoliciesAndPenaltyModal,
  SectionPolicyInfoButton,
  PenaltyMiniTimer,
  type SectionPolicyPayload,
} from "@/components/turismo/trip-policies-and-penalty-modal";
import { TripPaymentReceiptCard } from "@/components/turismo/trip-payment-receipt-card";
import { AppTravelerFullTripDialog } from "@/components/turismo/traveler-reaccommodation-and-curation";
import { ProposalRegulatoryNoticesSection } from "@/components/tourism/shared/ProposalRegulatoryNoticesSection";

export interface AppClientPortalTabProps {
  storeId: string;
  storeSlug: string;
  storeName: string;
  templateId: BrandedAppTemplateId;
  primaryNicheId?: string | null;
  initialAccessToken?: string | null;
  initialClientCode?: string | null;
  initialModule?: PortalModuleKey | null;
  storeWhatsapp?: string | null;
  allowSelfSignup?: boolean;
  onOpenDirectChat?: () => void;
  onAccessTokenChange?: (token: string | null) => void;
  coupons?: BrandedAppRuntimeBundleDTO["coupons"];
  giftCardProducts?: BrandedAppRuntimeBundleDTO["giftCardProducts"];
  className?: string;
}

type PortalFilterKey = PortalModuleKey;

const STATUS_LABELS: Record<string, string> = {
  pending: "Pendente",
  awaiting_payment: "Aguardando pagamento",
  paid: "Pago",
  confirmed: "Confirmado",
  preparing: "Em preparo",
  shipped: "Enviado",
  delivered: "Entregue",
  completed: "Concluído",
  cancelled: "Cancelado",
  signed: "Assinado",
  active: "Ativo",
  overdue: "Em atraso",
  awaiting_review: "Em análise",
};

export function AppClientPortalTab({
  storeId,
  storeSlug,
  storeName,
  templateId,
  primaryNicheId,
  initialAccessToken,
  initialClientCode,
  initialModule = null,
  storeWhatsapp,
  allowSelfSignup = true,
  onOpenDirectChat,
  onAccessTokenChange,
  coupons = [],
  giftCardProducts = [],
  className,
}: AppClientPortalTabProps) {
  const taxonomy = useMemo(
    () => resolveBrandedAppNicheTaxonomy(templateId, primaryNicheId),
    [templateId, primaryNicheId],
  );
  const queryClient = useQueryClient();
  const storageKey = `waesy_app_portal_token:${storeId}`;
  const [accessToken, setAccessToken] = useState<string | null>(() => {
    if (initialAccessToken?.trim()) return initialAccessToken.trim();
    if (typeof window !== "undefined") {
      try {
        return sessionStorage.getItem(storageKey) || null;
      } catch {
        return null;
      }
    }
    return null;
  });
  const [codeInput, setCodeInput] = useState<string>(initialClientCode?.trim() || "");
  const [verificationInput, setVerificationInput] = useState<string>("");
  const [ticketQrState, setTicketQrState] = useState<{ title: string; code: string } | null>(null);
  const [inspectedOrder, setInspectedOrder] = useState<any | null>(null);
  const [inspectedTrip, setInspectedTrip] = useState<any | null>(null);
  const [activeTripPolicy, setActiveTripPolicy] = useState<SectionPolicyPayload | null>(null);
  const [embeddedViewer, setEmbeddedViewer] = useState<{ title: string; url: string } | null>(null);
  const [selectedModule, setSelectedModule] = useState<PortalFilterKey | null>(initialModule || null);
  const filter = selectedModule;
  const [proofModalOpen, setProofModalOpen] = useState(false);
  const [selectedInstallmentId, setSelectedInstallmentId] = useState<string | null>(null);
  const [selectedInstallmentLabel, setSelectedInstallmentLabel] = useState<string>("");
  const [proofUrl, setProofUrl] = useState("");
  const [proofNotes, setProofNotes] = useState("");
  const [giftCardCodeInput, setGiftCardCodeInput] = useState("");
  const [giftCardBalanceResult, setGiftCardBalanceResult] = useState<{
    status?: string;
    wz_remaining?: number;
    brl_reference_cents?: number;
    message?: string;
  } | null>(null);
  const [ticketPrefill, setTicketPrefill] = useState<{
    ticketType: string;
    orderId?: string;
    title: string;
    description?: string;
    openForm: boolean;
  } | null>(null);

  const openPrefilledSupportTicket = (prefill: {
    ticketType: string;
    orderId?: string;
    title: string;
    description?: string;
  }) => {
    setTicketPrefill({ ...prefill, openForm: true });
    setSelectedModule("support_tickets");
  };

  useEffect(() => {
    setSelectedModule(initialModule || null);
  }, [initialModule]);

  useEffect(() => {
    const cleanInit = initialAccessToken?.trim();
    if (!cleanInit) return;
    setAccessToken(cleanInit);
    onAccessTokenChange?.(cleanInit);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem(storageKey, cleanInit);
      } catch {
        // Storage indisponível
      }
    }
  }, [initialAccessToken, onAccessTokenChange, storageKey]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["client-store-portal", storeId, accessToken || "session"],
    queryFn: () =>
      getClientStorePortalSummaryFn({
        data: { storeId, accessToken: accessToken || undefined },
      }),
  });

  useEffect(() => {
    if (data?.tokenInvalid && accessToken) {
      setAccessToken(null);
      onAccessTokenChange?.(null);
      if (typeof window !== "undefined") {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // Storage indisponível
        }
      }
    }
  }, [data?.tokenInvalid, accessToken, onAccessTokenChange, storageKey]);

  const { mutate: unlockByCode, isPending: isUnlocking } = useMutation({
    mutationFn: unlockClientStorePortalByCodeFn,
    onSuccess: (res) => {
      if (res?.magicToken) {
        setAccessToken(res.magicToken);
        onAccessTokenChange?.(res.magicToken);
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem(storageKey, res.magicToken);
          } catch {
            // Storage indisponível
          }
        }
        toast.success(`Acesso liberado (${res.clientCode})!`);
        queryClient.invalidateQueries({ queryKey: ["client-store-portal", storeId] });
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Não foi possível validar o código.");
    },
  });

  const { mutate: sendProof, isPending: isSubmittingProof } = useMutation({
    mutationFn: submitInstallmentProof,
    onSuccess: () => {
      toast.success("Comprovante enviado! Aguarde a confirmação da empresa.");
      setProofModalOpen(false);
      setProofUrl("");
      setProofNotes("");
      setSelectedInstallmentId(null);
      queryClient.invalidateQueries({ queryKey: ["client-store-portal", storeId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar comprovante.");
    },
  });

  const moduleItems = useMemo(() => {
    if (!data) return [];
    const proposalsList = Array.isArray(data.proposals) ? data.proposals : [];
    const docsCount = Array.isArray(data.profile?.documents) ? data.profile.documents.length : 0;
    const countMap: Record<PortalModuleKey, number> = {
      orders: data.orders.length,
      proposals: proposalsList.length,
      trips: data.trips.length,
      appointments: data.appointments.length,
      tickets: data.tickets.length,
      contracts: data.contracts.length,
      receivables: data.receivables.length,
      profile: docsCount,
      support_tickets: Number(data.support_tickets_count || 0),
      coupons: coupons.length,
      gift_cards: giftCardProducts.length,
    };
    const iconMap: Record<PortalModuleKey, React.ReactNode> = {
      orders: <ShoppingBag className="size-5" weight="bold" />,
      proposals: <FileText className="size-5" weight="bold" />,
      trips: <AirplaneTilt className="size-5" weight="bold" />,
      appointments: <CalendarCheck className="size-5" weight="bold" />,
      tickets: <Ticket className="size-5" weight="bold" />,
      contracts: <FileText className="size-5" weight="bold" />,
      receivables: <CreditCard className="size-5" weight="bold" />,
      profile: <UserCircle className="size-5" weight="bold" />,
      support_tickets: <Lifebuoy className="size-5" weight="bold" />,
      coupons: <Ticket className="size-5" weight="bold" />,
      gift_cards: <CreditCard className="size-5" weight="bold" />,
    };

    return taxonomy.moduleOrder.map((key) => ({
      key,
      title: taxonomy.moduleLabels[key].title,
      subtitle: taxonomy.moduleLabels[key].subtitle,
      count: countMap[key] || 0,
      icon: iconMap[key],
    }));
  }, [data, taxonomy]);

  const handleCopyPix = async (pixCode: string) => {
    try {
      await navigator.clipboard.writeText(pixCode);
      toast.success("Código PIX copiado!");
    } catch {
      toast.error("Não foi possível copiar o PIX.");
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center space-y-3">
        <p className="text-sm font-bold text-foreground">
          Não foi possível carregar sua área de cliente.
        </p>
        <Button type="button" variant="outline" onClick={() => refetch()} className="h-11 min-h-11">
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (!data.authenticated) {
    return (
      <AppContextualAuthCard
        storeId={storeId}
        storeName={storeName}
        storeWhatsapp={storeWhatsapp}
        allowSelfSignup={allowSelfSignup}
        tokenInvalid={Boolean(data.tokenInvalid)}
        initialClientCode={initialClientCode || ""}
        isUnlockingCode={isUnlocking}
        onUnlockByCode={(payload) => unlockByCode({ data: payload })}
        onAuthenticatedSession={async () => {
          await queryClient.invalidateQueries({ queryKey: ["client-store-portal", storeId] });
        }}
        className={className}
      />
    );
  }

  const totalCount =
    data.orders.length +
    data.appointments.length +
    data.trips.length +
    data.tickets.length +
    data.contracts.length +
    data.receivables.length;

  const cleanWaDigits = String(storeWhatsapp || "").replace(/\D/g, "");

  const handleLogoutMagicSession = () => {
    setAccessToken(null);
    onAccessTokenChange?.(null);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // Storage indisponível
      }
    }
    queryClient.invalidateQueries({ queryKey: ["client-store-portal", storeId] });
  };

  return (
    <div className={cn("space-y-5 pb-8", className)}>
      {/* Cabeçalho do Cliente Escopado no App Oficial */}
      <div className="rounded-2xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs font-semibold text-muted-foreground">
              {taxonomy.portalTitle} · {storeName}
            </p>
            {data.clientCode && (
              <Badge variant="outline" className="font-mono text-xs">
                {data.clientCode}
              </Badge>
            )}
          </div>
          <h2 className="text-base font-extrabold text-foreground">
            {data.userName || data.userEmail || "Cliente"}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenDirectChat && (
            <Button
              type="button"
              onClick={onOpenDirectChat}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChatCircleDots className="size-4" weight="bold" />
              <span>Chat Direto</span>
            </Button>
          )}
          {cleanWaDigits && (
            <Button
              asChild
              variant="outline"
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <a
                href={`https://wa.me/${cleanWaDigits}`}
                target="_blank"
                rel="noreferrer"
              >
                <WhatsappLogo className="size-4 text-success" />
                <span>WhatsApp</span>
              </a>
            </Button>
          )}
          {data.authMode === "magic_link" && (
            <Button
              type="button"
              variant="outline"
              onClick={handleLogoutMagicSession}
              className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SignOut className="size-4" />
              <span>Trocar Acesso</span>
            </Button>
          )}
        </div>
      </div>

      {/* Lista Modular Estilo "Minha Conta" Mobile */}
      {selectedModule === null ? (
        <section aria-label={taxonomy.portalTitle} className="space-y-3">
          <div className="px-1">
            <h3 className="text-sm font-extrabold text-foreground">{taxonomy.portalTitle}</h3>
            <p className="text-xs text-muted-foreground">{taxonomy.portalSubtitle}</p>
          </div>
          <div className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden">
            {moduleItems.map((mod) => (
              <button
                key={mod.key}
                type="button"
                onClick={() => setSelectedModule(mod.key)}
                className="w-full min-h-11 px-4 py-4 flex items-center justify-between gap-3 text-left hover:bg-muted/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    {mod.icon}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-foreground truncate">{mod.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{mod.subtitle}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {mod.count > 0 && (
                    <Badge variant="secondary" className="font-mono text-xs">
                      {mod.count}
                    </Badge>
                  )}
                  <CaretRight className="size-4 text-muted-foreground" />
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => setSelectedModule(null)}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4" />
            <span>Voltar para {taxonomy.portalTabLabel}</span>
          </Button>
          <span className="text-xs font-extrabold text-foreground truncate">
            {taxonomy.moduleLabels[selectedModule]?.title}
          </span>
        </div>
      )}

      {/* 1. Pedidos / Reservas */}
      {filter === "orders" && (
        <section aria-label={taxonomy.moduleLabels.orders.title} className="space-y-3">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.orders.title}</h3>
          {data.orders.length === 0 ? (
            <EmptyState
              title={`Sem registros em ${taxonomy.moduleLabels.orders.title}`}
              description={taxonomy.emptyPortalDescription}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.orders.map((order) => (
              <article
                key={order.id}
                className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold font-mono text-foreground">
                        #{order.order_number || order.id.slice(0, 8).toUpperCase()}
                      </span>
                      {order.is_rental && <Badge variant="secondary">Aluguel</Badge>}
                    </div>
                    <p className="text-xs font-semibold text-foreground truncate">
                      {order.first_item_title || `${order.items_count} item(ns)`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(order.created_at)}
                    </p>
                  </div>
                  <Badge variant="outline">
                    {STATUS_LABELS[order.status] || order.status}
                  </Badge>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/60">
                  <span className="text-sm font-black font-mono text-foreground">
                    {formatMoney(order.total_cents)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setInspectedOrder(order)}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Acompanhar
                  </Button>
                </div>
              </article>
            ))}
          </div>
          )}
        </section>
      )}

      {/* 1b. Propostas & Orçamentos */}
      {filter === "proposals" && (
        <section aria-label={taxonomy.moduleLabels.proposals.title} className="space-y-3">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.proposals.title}</h3>
          {!Array.isArray(data.proposals) || data.proposals.length === 0 ? (
            <EmptyState
              title={`Sem registros em ${taxonomy.moduleLabels.proposals.title}`}
              description={taxonomy.emptyPortalDescription}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.proposals.map((prop) => (
              <article
                key={prop.id}
                className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-foreground truncate">{prop.title}</h4>
                    <Badge variant="outline">{STATUS_LABELS[prop.status] || prop.status}</Badge>
                  </div>
                  {prop.destination && (
                    <p className="text-xs text-muted-foreground">{prop.destination}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {formatDate(prop.created_at)}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/60">
                  {prop.total_cents > 0 ? (
                    <span className="text-sm font-black font-mono text-foreground">
                      {formatMoney(prop.total_cents)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Sob consulta</span>
                  )}
                  {prop.public_token && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setEmbeddedViewer({
                          title: prop.title || "Proposta Comercial",
                          url: `/proposta/${prop.public_token}`,
                        })
                      }
                      className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Abrir Proposta
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
          )}
        </section>
      )}

      {/* 2. Viagens & Vouchers */}
      {filter === "trips" && (
        <section aria-label={taxonomy.moduleLabels.trips.title} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.trips.title}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  openPrefilledSupportTicket({
                    ticketType: "quote_request",
                    title: "Solicitação de Nova Cotação de Viagem",
                    description: "Gostaria de solicitar uma nova cotação de viagem (destino, datas e quantidade de viajantes):",
                  })
                }
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs font-bold cursor-pointer"
              >
                Solicitar Cotação
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  openPrefilledSupportTicket({
                    ticketType: "pre_boarding_meeting",
                    title: "Agendar Reunião de Pré-Embarque",
                    description: "Gostaria de agendar minha reunião de pré-embarque para tirar dúvidas da viagem.",
                  })
                }
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs font-bold cursor-pointer"
              >
                Reunião Pré-Embarque
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  openPrefilledSupportTicket({
                    ticketType: "visa_documents",
                    title: "Assessoria de Vistos, Documentos ou E-Ticket",
                    description: "Preciso de suporte com visto, documentação ou emissão de e-ticket:",
                  })
                }
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg text-xs font-bold cursor-pointer"
              >
                Vistos & Documentos
              </Button>
            </div>
          </div>
          {data.trips.length === 0 ? (
            <EmptyState
              title={`Sem registros em ${taxonomy.moduleLabels.trips.title}`}
              description={taxonomy.emptyPortalDescription}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.trips.map((trip) => (
              <article
                key={trip.id}
                className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between"
              >
                {(trip as { cover_image_url?: string | null }).cover_image_url && (
                  <div className="w-full h-32 sm:h-40 bg-muted overflow-hidden">
                    <img
                      src={(trip as { cover_image_url?: string | null }).cover_image_url || ""}
                      alt={trip.title}
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  </div>
                )}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-foreground truncate">{trip.title}</h4>
                    <Badge variant="outline">{STATUS_LABELS[trip.status] || trip.status}</Badge>
                  </div>
                  {trip.destination && (
                    <p className="text-xs text-muted-foreground">{trip.destination}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground font-mono">
                    {trip.locator_code && <span>LOC: {trip.locator_code}</span>}
                    {trip.departure_date && <span>Saída: {formatDate(trip.departure_date)}</span>}
                    {(trip as any).boarding_card?.stage && (
                      <Badge variant="secondary" className="text-2xs font-sans">
                        Embarque: {(trip as any).boarding_card.stage}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/60">
                  {!(trip as any).portal_content?.visibility?.hide_financial &&
                  typeof trip.total_cents === "number" &&
                  trip.total_cents > 0 ? (
                    <span className="text-sm font-black font-mono text-foreground">
                      {formatMoney(trip.total_cents)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Atendimento da agência</span>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="default"
                      onClick={() => setInspectedTrip(trip)}
                      className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Minha Viagem
                    </Button>
                    {trip.voucher_url && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setEmbeddedViewer({
                            title: trip.title || "Voucher da Viagem",
                            url: trip.voucher_url!,
                          })
                        }
                        className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
                      >
                        Voucher
                      </Button>
                    )}
                  </div>
                </div>
                </div>
              </article>
            ))}
          </div>
          )}
        </section>
      )}

      {/* 3. Agendamentos */}
      {filter === "appointments" && (
        <section aria-label={taxonomy.moduleLabels.appointments.title} className="space-y-3">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.appointments.title}</h3>
          {data.appointments.length === 0 ? (
            <EmptyState
              title={`Sem registros em ${taxonomy.moduleLabels.appointments.title}`}
              description={taxonomy.emptyPortalDescription}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.appointments.map((apt) => (
              <article
                key={apt.id}
                className="rounded-2xl border border-border bg-card p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-foreground truncate">{apt.service_title}</h4>
                  <Badge variant="outline">{STATUS_LABELS[apt.status] || apt.status}</Badge>
                </div>
                <p className="text-xs font-mono text-muted-foreground">
                  {formatDate(apt.scheduled_at)}
                </p>
                {typeof apt.price_cents === "number" && apt.price_cents > 0 && (
                  <p className="text-xs font-bold text-foreground">{formatMoney(apt.price_cents)}</p>
                )}
                {apt.status !== "cancelled" && apt.status !== "completed" && (
                  <div className="pt-2 border-t border-border/60">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        openPrefilledSupportTicket({
                          ticketType: "delivery_issue",
                          title: `Remarcar/Cancelar: ${apt.service_title}`,
                        })
                      }
                      className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Remarcar / Cancelar
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
          )}
          {data.appointments.length > 0 && primaryNicheId && primaryNicheId !== "tourism" && (
            <ProposalRegulatoryNoticesSection
              nicheId={primaryNicheId}
              destination={null}
              departureDate={data.appointments[0]?.scheduled_at || null}
            />
          )}
        </section>
      )}

      {/* 4. Ingressos */}
      {filter === "tickets" && (
        <section aria-label={taxonomy.moduleLabels.tickets.title} className="space-y-3">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.tickets.title}</h3>
          {data.tickets.length === 0 ? (
            <EmptyState
              title={`Sem registros em ${taxonomy.moduleLabels.tickets.title}`}
              description={taxonomy.emptyPortalDescription}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.tickets.map((tk) => (
              <article
                key={tk.id}
                className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-foreground truncate">{tk.event_title}</h4>
                    <Badge variant="outline">{STATUS_LABELS[tk.status] || tk.status}</Badge>
                  </div>
                  {tk.lot_name && <p className="text-xs text-muted-foreground">Lote: {tk.lot_name}</p>}
                  {tk.location && <p className="text-xs text-muted-foreground">{tk.location}</p>}
                  {tk.qr_code_token && (
                    <p className="text-xs font-mono font-bold text-primary">Código: {tk.qr_code_token}</p>
                  )}
                </div>
                {tk.qr_code_token && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setTicketQrState({
                        title: tk.event_title,
                        code: tk.qr_code_token!,
                      })
                    }
                    className="h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                  >
                    <QrCode className="size-4" />
                    <span>Exibir QR Code</span>
                  </Button>
                )}
              </article>
            ))}
          </div>
          )}
        </section>
      )}

      {/* 5. Contratos */}
      {filter === "contracts" && (
        <section aria-label={taxonomy.moduleLabels.contracts.title} className="space-y-3">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.contracts.title}</h3>
          {data.contracts.length === 0 ? (
            <EmptyState
              title={`Sem registros em ${taxonomy.moduleLabels.contracts.title}`}
              description={taxonomy.emptyPortalDescription}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.contracts.map((ct) => (
              <article
                key={ct.id}
                className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-foreground truncate">{ct.title}</h4>
                    <Badge variant="outline">{STATUS_LABELS[ct.status] || ct.status}</Badge>
                  </div>
                  {ct.verification_code && (
                    <p className="text-xs font-mono text-muted-foreground">
                      Autenticidade: {ct.verification_code}
                    </p>
                  )}
                </div>
                {ct.public_token ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setEmbeddedViewer({
                        title: ct.title || "Contrato Digital",
                        url: `/assinar/${ct.public_token}`,
                      })
                    }
                    className="h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Visualizar / Assinar
                  </Button>
                ) : (
                  <span className="text-xs font-medium text-muted-foreground">
                    {ct.signed_at ? `Assinado em ${formatDate(ct.signed_at)}` : "Em emissão"}
                  </span>
                )}
              </article>
            ))}
          </div>
          )}
        </section>
      )}

      {/* 6. Carnês & Financeiro */}
      {filter === "receivables" && (
        <section aria-label={taxonomy.moduleLabels.receivables.title} className="space-y-3">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.receivables.title}</h3>
          {data.receivables.length === 0 ? (
            <EmptyState
              title={`Sem registros em ${taxonomy.moduleLabels.receivables.title}`}
              description={taxonomy.emptyPortalDescription}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.receivables.map((rec) => (
              <article key={rec.id} className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-foreground">{rec.title}</h4>
                    <p className="text-xs text-muted-foreground font-mono">
                      Em aberto: {formatMoney(rec.remaining_cents)}
                    </p>
                  </div>
                  <Badge variant="outline">{STATUS_LABELS[rec.status] || rec.status}</Badge>
                </div>

                <div className="space-y-2 border-t border-border/60 pt-2">
                  {rec.installments.slice(0, 6).map((inst) => (
                    <div
                      key={inst.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-foreground">
                          Parcela {inst.installment_number} · {formatMoney(inst.amount_cents)}
                        </p>
                        <p className="text-muted-foreground font-mono">
                          Vencimento: {formatDate(inst.due_date)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {inst.status === "paid" ? (
                          <span className="inline-flex items-center gap-1 text-success font-bold">
                            <CheckCircle className="size-4" weight="fill" />
                            Pago
                          </span>
                        ) : (
                          <>
                            {inst.pix_copy_paste && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => handleCopyPix(inst.pix_copy_paste!)}
                                className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer"
                              >
                                <Copy className="size-3.5" />
                                <span>PIX</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => {
                                setSelectedInstallmentId(inst.id);
                                setSelectedInstallmentLabel(
                                  `${rec.title} — Parcela ${inst.installment_number}`,
                                );
                                setProofModalOpen(true);
                              }}
                              className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1 cursor-pointer"
                            >
                              <Upload className="size-3.5" />
                              <span>Comprovante</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
            </div>
          )}
        </section>
      )}

      {/* 7. Meu Perfil & Documentos */}
      {filter === "profile" && (
        <section aria-label={taxonomy.moduleLabels.profile.title}>
          <AppProfileDocumentsView
            storeId={storeId}
            storeName={storeName}
            accessToken={accessToken}
            profile={data.profile}
            documentTypes={taxonomy.documentTypes}
          />
        </section>
      )}

      {/* 7b. Cupons de Desconto da Empresa */}
      {filter === "coupons" && (
        <section aria-label={taxonomy.moduleLabels.coupons.title} className="space-y-3">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.coupons.title}</h3>
          {coupons.length === 0 ? (
            <EmptyState
              title="Nenhum cupom ativo no momento"
              description={`Quando ${storeName} liberar códigos promocionais, eles aparecerão aqui.`}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {coupons.map((coupon) => {
                const discountLabel =
                  coupon.discount_type === "percentage"
                    ? `${coupon.discount_value}% OFF`
                    : coupon.discount_type === "free_shipping"
                      ? "Frete Grátis"
                      : `${formatMoney(Math.round(Number(coupon.discount_value || 0) * 100))} OFF`;
                return (
                  <article
                    key={coupon.id}
                    className="rounded-2xl border border-border bg-card p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="secondary" className="font-mono font-bold">
                          {discountLabel}
                        </Badge>
                        {coupon.expires_at && (
                          <span className="text-xs text-muted-foreground font-mono">
                            Até {formatDate(coupon.expires_at)}
                          </span>
                        )}
                      </div>
                      <p className="text-base font-black font-mono tracking-wider text-foreground">
                        {coupon.code}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {coupon.min_order_cents && coupon.min_order_cents > 0
                          ? `Pedido mínimo: ${formatMoney(coupon.min_order_cents)}`
                          : "Aplicável diretamente no checkout deste aplicativo"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(coupon.code);
                          toast.success(`Cupom ${coupon.code} copiado!`);
                        } catch {
                          toast.info(`Cupom: ${coupon.code}`);
                        }
                      }}
                      className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
                    >
                      <Copy className="size-4" />
                      <span>Copiar Código</span>
                    </Button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 7c. Vales-Presente (Gift Cards) da Empresa */}
      {filter === "gift_cards" && (
        <section aria-label={taxonomy.moduleLabels.gift_cards.title} className="space-y-4">
          <h3 className="text-sm font-extrabold text-foreground">{taxonomy.moduleLabels.gift_cards.title}</h3>

          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div className="space-y-1">
              <h4 className="text-xs font-extrabold text-foreground">Resgatar ou Consultar Saldo de Vale-Presente</h4>
              <p className="text-xs text-muted-foreground">
                Informe o código do seu vale-presente emitido por {storeName}.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={giftCardCodeInput}
                onChange={(e) => setGiftCardCodeInput(e.target.value.toUpperCase())}
                placeholder="Ex.: WGC-XXXX-XXXX-XXXX"
                aria-label="Código do vale-presente"
                className="h-11 min-h-11 font-mono text-xs flex-1"
              />
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  const clean = giftCardCodeInput.trim();
                  if (!clean) {
                    toast.error("Informe o código do vale-presente.");
                    return;
                  }
                  try {
                    const res = await checkGiftCardBalance({ data: { code: clean } });
                    setGiftCardBalanceResult(res as any);
                    toast.success("Saldo consultado!");
                  } catch (err: any) {
                    toast.error(err?.message || "Não foi possível consultar o vale.");
                  }
                }}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
              >
                Consultar Saldo
              </Button>
              <Button
                type="button"
                onClick={async () => {
                  const clean = giftCardCodeInput.trim();
                  if (!clean) {
                    toast.error("Informe o código para resgatar.");
                    return;
                  }
                  try {
                    await claimGiftCard({ data: { code: clean } });
                    toast.success("Vale-presente resgatado com sucesso!");
                    setGiftCardCodeInput("");
                    setGiftCardBalanceResult(null);
                  } catch (err: any) {
                    toast.error(err?.message || "Não foi possível resgatar o vale.");
                  }
                }}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
              >
                Resgatar Vale
              </Button>
            </div>
            {giftCardBalanceResult && (
              <div className="rounded-xl border border-border bg-muted/40 p-3 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  Status: {giftCardBalanceResult.status || "Ativo"}
                </span>
                {typeof giftCardBalanceResult.brl_reference_cents === "number" && (
                  <span className="font-mono font-black text-primary">
                    Saldo: {formatMoney(giftCardBalanceResult.brl_reference_cents)}
                  </span>
                )}
              </div>
            )}
          </div>

          {giftCardProducts.length === 0 ? (
            <EmptyState
              title="Nenhum modelo de vale-presente publicado"
              description={`Você ainda pode resgatar ou consultar códigos recebidos de ${storeName} acima.`}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {giftCardProducts.map((gc) => (
                <article key={gc.id} className="rounded-2xl border border-border bg-card p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-foreground">{gc.name}</h4>
                    <Badge variant="secondary">Vale-Presente</Badge>
                  </div>
                  {gc.headline && <p className="text-xs text-muted-foreground">{gc.headline}</p>}
                  {gc.description && <p className="text-xs text-muted-foreground line-clamp-2">{gc.description}</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 8. Chamados de Suporte / SAC Escopados */}
      {filter === "support_tickets" && (
        <section aria-label={taxonomy.moduleLabels.support_tickets.title} className="space-y-3">
          <AppClientPortalTicketsView
            key={ticketPrefill ? `${ticketPrefill.ticketType}-${ticketPrefill.title}` : "default"}
            storeId={storeId}
            storeName={storeName}
            accessToken={accessToken}
            orders={data.orders?.map((o) => ({ id: o.id, order_number: o.order_number ?? undefined }))}
            initialTicketType={ticketPrefill?.ticketType}
            initialOrderId={ticketPrefill?.orderId}
            initialTitle={ticketPrefill?.title}
            initialOpenForm={ticketPrefill?.openForm}
          />
        </section>
      )}

      {/* Modal de Envio de Comprovante de Parcela */}
      <Dialog open={proofModalOpen} onOpenChange={setProofModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Enviar Comprovante</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {selectedInstallmentLabel}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold">Foto ou PDF do comprovante</Label>
              <ImageUpload
                value={proofUrl}
                onChange={setProofUrl}
                onRemove={() => setProofUrl("")}
                bucket="receipts"
                aspectPreset="free"
                label="Anexar comprovante"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold">Observações (opcional)</Label>
              <Textarea
                value={proofNotes}
                onChange={(e) => setProofNotes(e.target.value)}
                placeholder="Ex: Transferência PIX enviada hoje"
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setProofModalOpen(false)}
              className="h-11 min-h-11"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={!proofUrl || !selectedInstallmentId || isSubmittingProof}
              onClick={() => {
                if (!selectedInstallmentId || !proofUrl) return;
                sendProof({
                  data: {
                    installmentId: selectedInstallmentId,
                    proofUrl,
                    notes: proofNotes || undefined,
                    storeId,
                    accessToken: accessToken || undefined,
                  },
                });
              }}
              className="h-11 min-h-11 font-bold"
            >
              {isSubmittingProof ? "Enviando..." : "Confirmar Envio"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal QR Code do Ingresso dentro do App da Empresa */}
      <Dialog open={Boolean(ticketQrState)} onOpenChange={() => setTicketQrState(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {ticketQrState?.title || "Ingresso"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground font-mono">
              Código: {ticketQrState?.code}
            </DialogDescription>
          </DialogHeader>
          {ticketQrState?.code && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="p-3 rounded-2xl border border-border bg-background">
                <img
                  src={generateQrCodeDataUri(ticketQrState.code)}
                  alt={`QR Code do ingresso ${ticketQrState.code}`}
                  className="size-48"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(ticketQrState.code);
                  toast.success("Código do ingresso copiado!");
                }}
                className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer"
              >
                <Copy className="size-4" />
                <span>Copiar Código</span>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Inline Resumo do Pedido dentro do App da Empresa */}
      <Dialog open={Boolean(inspectedOrder)} onOpenChange={() => setInspectedOrder(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Pedido #{inspectedOrder?.order_number || String(inspectedOrder?.id || "").slice(0, 8).toUpperCase()}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {inspectedOrder?.created_at ? formatDate(inspectedOrder.created_at) : ""} ·{" "}
              {STATUS_LABELS[inspectedOrder?.status || "pending"] || inspectedOrder?.status}
            </DialogDescription>
          </DialogHeader>
          {inspectedOrder && (
            <div className="space-y-3 text-xs">
              {Array.isArray(inspectedOrder.items) && inspectedOrder.items.length > 0 ? (
                <div className="rounded-xl border border-border divide-y divide-border/60">
                  {inspectedOrder.items.map((it: any) => (
                    <div key={it.id} className="p-3 flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{it.product_title}</span>
                      {it.item_type && (
                        <Badge variant="outline" className="text-2xs uppercase">
                          {it.item_type}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">
                  {inspectedOrder.first_item_title || `${inspectedOrder.items_count} item(ns) no pedido`}
                </p>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-border/60">
                <span className="font-semibold text-muted-foreground">Total</span>
                <span className="text-base font-black font-mono text-foreground">
                  {formatMoney(Number(inspectedOrder.total_cents || 0))}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const num = inspectedOrder.order_number || String(inspectedOrder.id || "").slice(0, 8).toUpperCase();
                  setInspectedOrder(null);
                  openPrefilledSupportTicket({
                    ticketType: "return_exchange",
                    orderId: inspectedOrder.id,
                    title: `Troca/Devolução Pedido #${num}`,
                  });
                }}
                className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer"
              >
                Solicitar Troca ou Devolução
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Inline Detalhes da Viagem dentro do App da Empresa */}
      <AppTravelerFullTripDialog
        trip={inspectedTrip}
        storeName={storeName}
        storeWhatsapp={storeWhatsapp}
        open={Boolean(inspectedTrip)}
        onOpenChange={(o) => {
          if (!o) setInspectedTrip(null);
        }}
        onOpenSupport={(title) =>
          openPrefilledSupportTicket({
            ticketType: "delivery_issue",
            title,
          })
        }
      />

      {/* Modal Integrado para Visualização de Propostas, Contratos & Vouchers sem sair do App */}
      <Dialog open={Boolean(embeddedViewer)} onOpenChange={() => setEmbeddedViewer(null)}>
        <DialogContent className="max-w-4xl w-full h-dvh sm:h-160 p-0 overflow-hidden rounded-2xl flex flex-col z-50">
          <DialogHeader className="p-4 border-b border-border bg-card shrink-0">
            <DialogTitle className="text-sm font-bold truncate">
              {embeddedViewer?.title || "Visualizador do Cliente"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {storeName} · Visualização segura dentro do aplicativo
            </DialogDescription>
          </DialogHeader>
          {embeddedViewer?.url && (
            <iframe
              src={embeddedViewer.url}
              title={embeddedViewer.title}
              className="flex-1 w-full border-0 bg-background"
            />
          )}
        </DialogContent>
      </Dialog>

      <TripPoliciesAndPenaltyModal
        open={Boolean(activeTripPolicy)}
        onOpenChange={(open) => {
          if (!open) setActiveTripPolicy(null);
        }}
        policy={activeTripPolicy}
      />
    </div>
  );
}
