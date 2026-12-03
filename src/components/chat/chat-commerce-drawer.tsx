import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calendar, CreditCard, Loader2, Package, Plus, Search, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/state/states";
import {
  addChatCartItem,
  createChatAppointment,
  getChatAvailableSlots,
  getChatCartSummary,
  listChatBookingServices,
  processChatOrderPayment,
  requestChatQuote,
  searchChatCommerceProducts,
  updateChatCartItemQuantity,
} from "@/services/chat-commerce.functions";
import { formatMoney } from "@/lib/money";

export interface ChatCommerceDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  onInsertSummaryIntoChat?: (text: string) => void;
}

export function ChatCommerceDrawer({
  open,
  onOpenChange,
  storeId,
  customerName,
  customerEmail,
  customerPhone,
  onInsertSummaryIntoChat,
}: ChatCommerceDrawerProps) {
  const [section, setSection] = useState<"catalog" | "booking" | "quote">("catalog");
  const [search, setSearch] = useState("");
  const [cartId, setCartId] = useState<string | undefined>(undefined);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [bookingDate, setBookingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookingSlot, setBookingSlot] = useState("");
  const [bookingBusy, setBookingBusy] = useState(false);

  const [quoteText, setQuoteText] = useState("");
  const [quoteBusy, setQuoteBusy] = useState(false);

  const {
    data: products = [],
    isLoading: loadingProducts,
    isError: errorProducts,
    refetch: refetchProducts,
  } = useQuery<any[]>({
    queryKey: ["chat-commerce-products", storeId, search],
    queryFn: async () => {
      const res = await searchChatCommerceProducts({
        data: { storeId, query: search.trim() || undefined, limit: 20 },
      });
      return Array.isArray(res) ? res : [];
    },
    enabled: open && Boolean(storeId) && section === "catalog",
  });

  const { data: cartSummary, refetch: refetchCart } = useQuery<any>({
    queryKey: ["chat-commerce-cart", storeId, cartId],
    queryFn: async () => getChatCartSummary({ data: { storeId, cartId } }),
    enabled: open && Boolean(storeId) && section === "catalog",
  });

  const { data: services = [], isLoading: loadingServices } = useQuery<any[]>({
    queryKey: ["chat-commerce-services", storeId],
    queryFn: async () => {
      const res = await listChatBookingServices({ data: { storeId } });
      return Array.isArray(res) ? res : [];
    },
    enabled: open && Boolean(storeId) && section === "booking",
  });

  const { data: slots = [], isLoading: loadingSlots } = useQuery<any[]>({
    queryKey: ["chat-commerce-slots", selectedServiceId, bookingDate],
    queryFn: async () => {
      const res = await getChatAvailableSlots({
        data: { serviceId: selectedServiceId, date: bookingDate },
      });
      return Array.isArray(res) ? res : [];
    },
    enabled: open && section === "booking" && Boolean(selectedServiceId) && Boolean(bookingDate),
  });

  const handleAddToCart = async (product: any) => {
    setBusyProductId(product.id);
    try {
      const res: any = await addChatCartItem({
        data: {
          cartId: cartSummary?.cartId || cartId,
          storeId,
          productId: product.id,
          quantity: 1,
          unitPriceCents: Number(product.priceCents ?? product.price_cents ?? 0),
          productTitle: product.title || product.name,
        },
      });
      if (res?.cartId) setCartId(res.cartId);
      toast.success(`"${product.title || product.name}" adicionado ao carrinho.`);
      await refetchCart();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao adicionar item.");
    } finally {
      setBusyProductId(null);
    }
  };

  const handleUpdateQty = async (cartItemId: string, quantity: number) => {
    try {
      await updateChatCartItemQuantity({ data: { cartItemId, quantity } });
      await refetchCart();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar quantidade.");
    }
  };

  const handleCheckoutCart = async () => {
    const activeCartId = cartSummary?.cartId || cartId;
    if (!activeCartId) return;
    setPaying(true);
    try {
      const res: any = await processChatOrderPayment({
        data: {
          cartId: activeCartId,
          idempotencyKey: `chat-${activeCartId.slice(0, 8)}-${Date.now()}`,
          paymentMethod: "pix",
          customerName: (customerName || "Cliente Chat").trim(),
          customerEmail: (customerEmail || "cliente@waesy.com.br").trim(),
          customerPhone: customerPhone || undefined,
        },
      });
      const summary = `Pedido gerado via Chat Commerce (${formatMoney(Number(cartSummary?.totalCents || 0))}).${res?.paymentUrl ? ` Link: ${res.paymentUrl}` : ""}`;
      onInsertSummaryIntoChat?.(summary);
      toast.success("Pedido e cobrança Pix gerados pelo Chat Commerce.");
      await refetchCart();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar cobrança.");
    } finally {
      setPaying(false);
    }
  };

  const handleBookSlot = async () => {
    if (!selectedServiceId || !bookingSlot) return;
    setBookingBusy(true);
    try {
      await createChatAppointment({
        data: {
          serviceId: selectedServiceId,
          storeId,
          scheduledAt: bookingSlot,
          guestName: customerName || undefined,
          guestPhone: customerPhone || undefined,
        },
      });
      toast.success("Agendamento confirmado pelo Chat Commerce.");
      onInsertSummaryIntoChat?.(`Agendamento confirmado para ${bookingDate} (${bookingSlot}).`);
      setBookingSlot("");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao agendar horário.");
    } finally {
      setBookingBusy(false);
    }
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quoteText.trim().length < 5) {
      toast.error("Descreva a demanda com pelo menos 5 caracteres.");
      return;
    }
    setQuoteBusy(true);
    try {
      await requestChatQuote({
        data: {
          storeId,
          conditions: quoteText.trim(),
          guestName: customerName || undefined,
          guestPhone: customerPhone || undefined,
        },
      });
      toast.success("Solicitação de orçamento registrada.");
      onInsertSummaryIntoChat?.(`Orçamento registrado: ${quoteText.trim()}`);
      setQuoteText("");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao registrar orçamento.");
    } finally {
      setQuoteBusy(false);
    }
  };

  const cartItems = Array.isArray(cartSummary?.items) ? cartSummary.items : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-5">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <ShoppingBag className="size-4 text-primary" />
            <span>Chat Commerce</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Monte carrinho, agende serviços ou gere orçamento Pix direto no atendimento.
          </SheetDescription>
        </SheetHeader>

        <div className="flex items-center gap-2 border-b border-border/60 pb-3">
          {(
            [
              { id: "catalog", label: "Catálogo & Carrinho", icon: Package },
              { id: "booking", label: "Agendamento", icon: Calendar },
              { id: "quote", label: "Orçamento", icon: CreditCard },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <Button
                key={tab.id}
                type="button"
                variant={active ? "secondary" : "outline"}
                onClick={() => setSection(tab.id)}
                className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 flex-1 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-3.5" />
                <span>{tab.label}</span>
              </Button>
            );
          })}
        </div>

        {section === "catalog" && (
          <div className="space-y-4">
            <div className="relative">
              <Search className="size-4 text-muted-foreground absolute left-3 top-3.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar produto ou pacote da empresa..."
                className="h-11 min-h-11 pl-9 text-xs rounded-lg"
              />
            </div>

            {loadingProducts ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                <span>Carregando catálogo...</span>
              </div>
            ) : errorProducts ? (
              <ErrorState title="Erro ao consultar catálogo" description="Falha ao listar itens." onRetry={() => void refetchProducts()} />
            ) : products.length === 0 ? (
              <EmptyState title="Nenhum item encontrado" description="Cadastre produtos ou refine a busca." />
            ) : (
              <div className="divide-y divide-border/60 border-t border-b border-border/60">
                {products.map((prod) => (
                  <div key={prod.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{prod.title || prod.name}</p>
                      <p className="text-xs font-mono text-primary">
                        {formatMoney(Number(prod.priceCents ?? prod.price_cents ?? 0))}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busyProductId === prod.id}
                      onClick={() => void handleAddToCart(prod)}
                      className="h-11 min-h-11 px-3 text-xs font-semibold gap-1 shrink-0 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {busyProductId === prod.id ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" /> : <Plus className="size-3.5" />}
                      <span>Adicionar</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {cartItems.length > 0 && (
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">Carrinho ({cartItems.length})</span>
                  <Badge variant="secondary" className="font-mono text-xs">
                    {formatMoney(Number(cartSummary?.totalCents || 0))}
                  </Badge>
                </div>
                <div className="divide-y divide-border/50">
                  {cartItems.map((item: any) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate flex-1">{item.productTitle || item.title}</span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void handleUpdateQty(item.id, Math.max(0, Number(item.quantity || 1) - 1))}
                          className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 p-0 text-xs"
                        >
                          -
                        </Button>
                        <span className="w-6 text-center font-mono">{item.quantity}</span>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void handleUpdateQty(item.id, Number(item.quantity || 1) + 1)}
                          className="size-11 min-h-11 min-w-11 sm:size-8 sm:min-h-0 sm:min-w-0 p-0 text-xs"
                        >
                          +
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  disabled={paying}
                  onClick={() => void handleCheckoutCart()}
                  className="w-full h-11 min-h-11 text-xs font-semibold gap-2 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {paying ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <CreditCard className="size-4" />}
                  <span>Gerar Cobrança Pix</span>
                </Button>
              </div>
            )}
          </div>
        )}

        {section === "booking" && (
          <div className="space-y-4">
            {loadingServices ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                <span>Carregando serviços...</span>
              </div>
            ) : services.length === 0 ? (
              <EmptyState title="Nenhum serviço agendável" description="Cadastre serviços na agenda da empresa." />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {services.map((svc: any) => (
                    <Button
                      key={svc.id}
                      type="button"
                      variant={selectedServiceId === svc.id ? "secondary" : "outline"}
                      onClick={() => setSelectedServiceId(svc.id)}
                      className="h-11 min-h-11 px-3 text-xs rounded-lg cursor-pointer"
                    >
                      {svc.title || svc.name}
                    </Button>
                  ))}
                </div>
                <Input
                  type="date"
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="h-11 min-h-11 text-xs rounded-lg"
                />
                {loadingSlots ? (
                  <p className="text-xs text-muted-foreground">Buscando horários livres...</p>
                ) : slots.length === 0 ? (
                  <EmptyState title="Sem horários livres" description="Escolha outro serviço ou data." />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {slots.map((s: any) => {
                      const val = typeof s === "string" ? s : s.iso || s.start || s.time;
                      return (
                        <Button
                          key={val}
                          type="button"
                          variant={bookingSlot === val ? "secondary" : "outline"}
                          onClick={() => setBookingSlot(val)}
                          className="h-11 min-h-11 px-3 text-xs font-mono rounded-lg cursor-pointer"
                        >
                          {typeof s === "string" ? s : s.label || s.time || val}
                        </Button>
                      );
                    })}
                  </div>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  disabled={bookingBusy || !selectedServiceId || !bookingSlot}
                  onClick={() => void handleBookSlot()}
                  className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {bookingBusy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
                  Confirmar Agendamento
                </Button>
              </div>
            )}
          </div>
        )}

        {section === "quote" && (
          <form onSubmit={handleSubmitQuote} className="space-y-3">
            <Textarea
              value={quoteText}
              onChange={(e) => setQuoteText(e.target.value)}
              rows={4}
              placeholder="Descreva itens, datas ou condições para o orçamento..."
              className="text-xs rounded-lg"
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={quoteBusy || quoteText.trim().length < 5}
              className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer"
            >
              {quoteBusy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
              Registrar Orçamento
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
