import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowsClockwise,
  CheckCircle,
  Copy,
  CreditCard,
  MapPin,
  Package,
  QrCode,
  Receipt,
  ShoppingBag,
  Truck,
  User,
  WarningCircle,
} from "@phosphor-icons/react";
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
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/state/states";
import { useCartContext } from "@/lib/cart-context";
import { formatMoney } from "@/lib/money";
import { humanizeErrorMessage } from "@/lib/humanize-error";
import { generateQrCodeDataUri } from "@/lib/qr-code";
import { cn } from "@/lib/utils";
import {
  applyCouponToCart,
  getCart,
  updateCartContact,
  updateCartShipping,
} from "@/services/cart.functions";
import {
  getStoreCheckoutConfig,
  processCheckout,
  type CheckoutDynamicConfig,
} from "@/services/checkout.functions";
import {
  getGatewayStatus,
  getPublicPaymentMethods,
  initiatePaymentTransaction,
} from "@/services/payment.functions";
import { calculateShipping } from "@/services/shipping.functions";
import { getProfile } from "@/services/auth.functions";
import { getMyKycStatus } from "@/services/kyc.functions";
import { getUserAddresses, type UserAddressDTO } from "@/services/addresses.functions";
import type { BrandedAppRuntimeBundleDTO, BrandedAppUnitSummaryDTO } from "@/types/branded-app";

export interface AppCheckoutSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: BrandedAppRuntimeBundleDTO["store"];
  activeUnit?: BrandedAppUnitSummaryDTO | null;
  appSlug: string;
  onNavigateToOrders?: () => void;
  onNavigateToCatalog?: () => void;
}

interface CompletedOrderState {
  orderId?: string;
  orderToken: string;
  shortId?: string;
  totalCents: number;
  paymentMethod: "pix" | "manual" | "receipt";
  paymentStatus?: "confirmed" | "payment_pending" | "payment_pending_error";
  paymentError?: string | null;
  pixQrCode?: string;
  pixQrCodeBase64?: string;
}

function sanitizeCheckoutErrorMessage(err: unknown, fallback: string): string {
  const raw = humanizeErrorMessage(err, fallback);
  return raw.replace(/\/conta\/[^\s.),]+/gi, "seu perfil").trim() || fallback;
}

export function AppCheckoutSheet({
  open,
  onOpenChange,
  store,
  activeUnit = null,
  appSlug,
  onNavigateToOrders,
  onNavigateToCatalog,
}: AppCheckoutSheetProps) {
  const { globalCarts, refreshCart, unselectedItemIds } = useCartContext();
  const contextStoreCart = useMemo(
    () => (globalCarts || []).find((c) => c.storeId === store.id) || null,
    [globalCarts, store.id],
  );

  const {
    data: fetchedBootstrap,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["branded-app-checkout-bootstrap", store.id, contextStoreCart?.id || "none"],
    enabled: Boolean(open && store.id),
    queryFn: async () => {
      const [scopedCart, userProfile, userAddresses, paymentMethods, isGatewayConfigured] =
        await Promise.all([
          getCart({ data: { storeId: store.id } }).catch(() => null),
          getProfile().catch(() => null),
          getUserAddresses().catch(() => []),
          getPublicPaymentMethods({ data: { storeId: store.id } }).catch(() => []),
          getGatewayStatus({ data: { storeId: store.id } }).catch(() => false),
        ]);
      const resolvedCart = scopedCart || contextStoreCart;
      const [checkoutConfig, kycInfo] = await Promise.all([
        resolvedCart?.id
          ? getStoreCheckoutConfig({
              data: { storeId: store.id, cartId: resolvedCart.id },
            }).catch(() => null)
          : Promise.resolve(null),
        userProfile ? getMyKycStatus().catch(() => null) : Promise.resolve(null),
      ]);

      return {
        cart: resolvedCart,
        userProfile,
        kycStatus: (kycInfo as any)?.status ? String((kycInfo as any).status) : null,
        userAddresses: (userAddresses || []) as UserAddressDTO[],
        paymentMethods: (paymentMethods || []) as Array<{
          id: string;
          name: string;
          instructions?: string;
          surcharge_percentage?: number;
          discount_percentage?: number;
        }>,
        isGatewayConfigured: Boolean(isGatewayConfigured),
        checkoutConfig: checkoutConfig as CheckoutDynamicConfig | null,
      };
    },
  });

  const activeCart = fetchedBootstrap?.cart || contextStoreCart;
  const userProfile = fetchedBootstrap?.userProfile || null;
  const kycStatus = fetchedBootstrap?.kycStatus || null;
  const requiresKycNotice = Boolean(userProfile && kycStatus && kycStatus !== "verified");
  const userAddresses = fetchedBootstrap?.userAddresses || [];
  const manualMethods = fetchedBootstrap?.paymentMethods || [];
  const isGatewayConfigured = Boolean(fetchedBootstrap?.isGatewayConfigured);

  const settings = (store.settings || {}) as Record<string, any>;
  const allowDelivery =
    (activeUnit ? activeUnit.accepts_delivery !== false : true) &&
    settings.allow_delivery !== false &&
    settings.delivery_enabled !== false &&
    settings.order_types?.delivery !== false;
  const allowPickup =
    (activeUnit ? activeUnit.accepts_pickup !== false : true) &&
    settings.allow_pickup !== false &&
    settings.pickup_enabled !== false &&
    settings.allow_takeaway !== false &&
    settings.order_types?.takeout !== false;
  const minOrderCents = activeUnit?.min_order_cents ? Number(activeUnit.min_order_cents) : 0;

  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerDocument, setCustomerDocument] = useState("");

  const [shippingMethod, setShippingMethod] = useState<"pickup" | "manual_table" | "provider">(
    allowDelivery ? "manual_table" : "pickup",
  );
  const [zipcode, setZipcode] = useState("");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState(store.city || "");
  const [stateUf, setStateUf] = useState(store.state || "");
  const [shippingRates, setShippingRates] = useState<any[]>([]);
  const [selectedRateId, setSelectedRateId] = useState<string | null>(null);
  const [selectedShippingCents, setSelectedShippingCents] = useState<number>(0);
  const [isCalculatingShipping, setIsCalculatingShipping] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<"pix" | "manual" | "receipt">(
    "pix",
  );
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const [orderNotes, setOrderNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<CompletedOrderState | null>(null);

  useEffect(() => {
    if (!open) {
      setCompletedOrder(null);
    }
  }, [open]);

  useEffect(() => {
    if (userProfile) {
      setCustomerName((prev) => prev || userProfile.fullName || "");
      setCustomerEmail((prev) => prev || userProfile.email || "");
      setCustomerPhone((prev) => prev || userProfile.phone || "");
      setCustomerDocument((prev) => prev || userProfile.cpf || "");
    }
  }, [userProfile]);

  useEffect(() => {
    if (requiresKycNotice && manualMethods.length > 0) {
      setPaymentMethod("manual");
      setPaymentMethodId((prev) => prev || manualMethods[0].id);
      return;
    }
    if (isGatewayConfigured) {
      setPaymentMethod((prev) => (prev === "receipt" || prev === "manual" ? "pix" : prev));
    } else if (manualMethods.length > 0) {
      setPaymentMethod("manual");
      setPaymentMethodId((prev) => prev || manualMethods[0].id);
    } else {
      setPaymentMethod("receipt");
    }
  }, [isGatewayConfigured, manualMethods, requiresKycNotice]);

  useEffect(() => {
    if (!allowDelivery && allowPickup) {
      setShippingMethod("pickup");
      setSelectedShippingCents(0);
    }
  }, [allowDelivery, allowPickup]);

  const handleCalculateCepShipping = async (rawZip: string) => {
    const cleanZip = rawZip.replace(/\D/g, "");
    setZipcode(cleanZip);
    if (cleanZip.length !== 8 || !activeCart?.id) {
      setShippingRates([]);
      return;
    }

    setIsCalculatingShipping(true);
    try {
      let resolvedNeighborhood = neighborhood;
      let resolvedCity = city;
      try {
        const viaRes = await fetch(`https://viacep.com.br/ws/${cleanZip}/json/`);
        const viaData = await viaRes.json();
        if (viaData && !viaData.erro) {
          setStreet((prev) => viaData.logradouro || prev);
          setNeighborhood((prev) => viaData.bairro || prev);
          setCity((prev) => viaData.localidade || prev);
          setStateUf((prev) => viaData.uf || prev);
          resolvedNeighborhood = viaData.bairro || resolvedNeighborhood;
          resolvedCity = viaData.localidade || resolvedCity;
        }
      } catch {
        // ViaCEP indisponível; prossegue com cálculo na loja
      }

      const rates = await calculateShipping({
        data: {
          zipcode: cleanZip,
          cartId: activeCart.id,
          storeId: store.id,
          neighborhood: resolvedNeighborhood || undefined,
          city: resolvedCity || undefined,
        },
      });
      if (Array.isArray(rates) && rates.length > 0) {
        setShippingRates(rates);
        const firstRate = rates[0];
        const nextMethod: "manual_table" | "provider" = String(firstRate.provider || "")
          .toLowerCase()
          .includes("melhorenvio")
          ? "provider"
          : "manual_table";
        setShippingMethod(nextMethod);
        setSelectedRateId(firstRate.id || firstRate.service_name || "rate-0");
        const initialCents = Number(firstRate.price_cents || 0);
        setSelectedShippingCents(initialCents);
        const shipRes = await updateCartShipping({
          data: {
            zipcode: cleanZip,
            method: firstRate.service_name || firstRate.provider || "delivery",
            cents: initialCents,
            neighborhood: resolvedNeighborhood || undefined,
            cartId: activeCart.id,
            storeId: store.id,
          },
        }).catch(() => null);
        if (shipRes && typeof (shipRes as any).shippingCents === "number") {
          setSelectedShippingCents((shipRes as any).shippingCents);
        }
      } else {
        setShippingRates([]);
      }
    } catch {
      toast.error("Não foi possível calcular o frete agora.");
    } finally {
      setIsCalculatingShipping(false);
    }
  };

  const handleSelectAddress = (addr: UserAddressDTO) => {
    const cleanZip = String(addr.zipcode || "").replace(/\D/g, "");
    setStreet(addr.street || "");
    setNumber(addr.number || "");
    setComplement(addr.complement || "");
    setNeighborhood(addr.neighborhood || "");
    setCity(addr.city || "");
    setStateUf(addr.state || "");
    if (cleanZip.length === 8) {
      void handleCalculateCepShipping(cleanZip);
    } else {
      setZipcode(cleanZip);
    }
  };

  const handleSelectPickup = async () => {
    setShippingMethod("pickup");
    setSelectedRateId("pickup");
    setSelectedShippingCents(0);
    await updateCartShipping({
      data: {
        zipcode: "00000",
        method: "pickup",
        cents: 0,
        cartId: activeCart?.id,
        storeId: store.id,
      },
    }).catch(() => null);
  };

  const handleApplyCoupon = async () => {
    const clean = promoCode.trim().toUpperCase();
    if (!clean) return;
    setIsApplyingPromo(true);
    try {
      const res = await applyCouponToCart({
        data: { code: clean, cartId: activeCart?.id, storeId: store.id },
      });
      if ((res as any)?.status === "error") {
        toast.error((res as any)?.message || "Cupom inválido.");
        return;
      }
      toast.success((res as any)?.message || "Cupom aplicado!");
      setPromoCode("");
      await refetch();
      await refreshCart();
    } catch (err: unknown) {
      toast.error(sanitizeCheckoutErrorMessage(err, "Cupom inválido."));
    } finally {
      setIsApplyingPromo(false);
    }
  };

  const selectedItems = useMemo(
    () => (activeCart?.items || []).filter((item: any) => !unselectedItemIds.has(item.id)),
    [activeCart?.items, unselectedItemIds],
  );
  const selectedItemCount = useMemo(
    () => selectedItems.reduce((acc: number, item: any) => acc + (item.qty || 1), 0),
    [selectedItems],
  );
  const hasPartialSelection = Boolean(
    activeCart?.items?.length && selectedItems.length < activeCart.items.length,
  );
  const subtotalCents = useMemo(() => {
    if (!hasPartialSelection && typeof activeCart?.subtotalCents === "number") {
      return Number(activeCart.subtotalCents || 0);
    }
    return selectedItems.reduce(
      (sum: number, item: any) => sum + Number(item.priceCents || 0) * Number(item.qty || 1),
      0,
    );
  }, [activeCart?.subtotalCents, hasPartialSelection, selectedItems]);
  const discountCents = Number(activeCart?.discountCents || 0);
  const shippingCents =
    shippingMethod === "pickup"
      ? 0
      : selectedRateId
        ? selectedShippingCents
        : Number(activeCart?.shippingCents || 0);

  const selectedManualMethod = manualMethods.find((m) => m.id === paymentMethodId) || null;
  const manualDiscountCents =
    paymentMethod === "manual" && Number(selectedManualMethod?.discount_percentage || 0) > 0
      ? Math.floor(subtotalCents * (Number(selectedManualMethod?.discount_percentage) / 100))
      : 0;
  const manualSurchargeCents =
    paymentMethod === "manual" && Number(selectedManualMethod?.surcharge_percentage || 0) > 0
      ? Math.floor(subtotalCents * (Number(selectedManualMethod?.surcharge_percentage) / 100))
      : 0;

  const totalCents = Math.max(
    0,
    subtotalCents + shippingCents - discountCents - manualDiscountCents + manualSurchargeCents,
  );

  const handleRetryPixPayment = async () => {
    if (!completedOrder) return;
    setIsRetryingPayment(true);
    try {
      const payRes = await initiatePaymentTransaction({
        data: {
          orderId: completedOrder.orderId || completedOrder.orderToken,
          publicToken: completedOrder.orderToken,
          method: "pix",
          amountCents: completedOrder.totalCents,
          channel: "branded_app",
        },
      });
      setCompletedOrder((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: "confirmed",
              paymentError: null,
              pixQrCode: (payRes as any)?.pix?.qrCode,
              pixQrCodeBase64: (payRes as any)?.pix?.qrCodeBase64,
            }
          : prev,
      );
      toast.success("Código PIX gerado com sucesso!");
    } catch (err: unknown) {
      const safeMsg = sanitizeCheckoutErrorMessage(
        err,
        "Não foi possível gerar o PIX agora. Tente novamente ou acompanhe em Meus Pedidos.",
      );
      setCompletedOrder((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: "payment_pending_error",
              paymentError: safeMsg,
            }
          : prev,
      );
      toast.error(safeMsg);
    } finally {
      setIsRetryingPayment(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!activeCart?.id || selectedItems.length === 0) {
      toast.error("Selecione ao menos um item na sacola.");
      return;
    }
    if (minOrderCents > 0 && subtotalCents < minOrderCents) {
      toast.error(`Pedido mínimo desta unidade: ${formatMoney(minOrderCents)}.`);
      return;
    }
    if (
      customerName.trim().length < 3 ||
      !customerEmail.includes("@") ||
      customerPhone.replace(/\D/g, "").length < 8
    ) {
      toast.error("Informe nome completo (mínimo 3 caracteres), e-mail válido e WhatsApp.");
      return;
    }
    if (shippingMethod !== "pickup") {
      if (!zipcode || !street.trim() || !number.trim() || !neighborhood.trim() || !city.trim() || !stateUf.trim()) {
        toast.error("Preencha o endereço completo de entrega.");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      await updateCartContact({
        data: {
          guestEmail: customerEmail.trim(),
          guestPhone: customerPhone.trim(),
          cartId: activeCart.id,
          storeId: store.id,
        },
      }).catch(() => null);

      const selectedIds = selectedItems.map((it: any) => String(it.id));
      const res = await processCheckout({
        data: {
          cartId: activeCart.id,
          selectedItemIds: selectedIds,
          ...(activeUnit?.id && !activeUnit.is_franchise ? { locationId: activeUnit.id } : {}),
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          customerDocument: customerDocument.trim() || undefined,
          shippingMethod,
          shippingAddress:
            shippingMethod === "pickup"
              ? undefined
              : {
                  zipcode: zipcode.replace(/\D/g, ""),
                  street: street.trim(),
                  number: number.trim(),
                  complement: complement.trim() || undefined,
                  neighborhood: neighborhood.trim(),
                  city: city.trim(),
                  state: stateUf.trim().toUpperCase().slice(0, 2),
                },
          paymentMethod,
          paymentMethodId: paymentMethod === "manual" ? paymentMethodId : undefined,
          notes: orderNotes.trim() || undefined,
          checkoutNicheMetadata: {
            channel: "branded_app",
            appSlug,
            storeId: store.id,
          },
        },
      });

      if ((res as any)?.status === "error" || !(res as any)?.orderToken) {
        toast.error((res as any)?.message || "Não foi possível finalizar o pedido.");
        return;
      }

      let pixQrCode: string | undefined;
      let pixQrCodeBase64: string | undefined;
      let paymentStatus: CompletedOrderState["paymentStatus"] = "confirmed";
      let paymentError: string | null = null;

      if (paymentMethod === "pix" && totalCents > 0) {
        try {
          const payRes = await initiatePaymentTransaction({
            data: {
              orderId: (res as any).orderId || (res as any).orderToken,
              publicToken: (res as any).orderToken,
              method: "pix",
              amountCents: totalCents,
              channel: "branded_app",
            },
          });
          pixQrCode = (payRes as any)?.pix?.qrCode;
          pixQrCodeBase64 = (payRes as any)?.pix?.qrCodeBase64;
        } catch (payErr: unknown) {
          paymentStatus = "payment_pending_error";
          paymentError = sanitizeCheckoutErrorMessage(
            payErr,
            "Pedido registrado, mas não foi possível gerar o PIX automaticamente. Tente novamente abaixo.",
          );
        }
      }

      await refreshCart().catch(() => null);
      setCompletedOrder({
        orderId: (res as any).orderId,
        orderToken: (res as any).orderToken,
        shortId: (res as any).shortId,
        totalCents,
        paymentMethod,
        paymentStatus,
        paymentError,
        pixQrCode,
        pixQrCodeBase64,
      });
      if (paymentStatus === "payment_pending_error") {
        toast.error(paymentError || "Falha ao iniciar o pagamento PIX.");
      } else {
        toast.success("Pedido confirmado!");
      }
    } catch (err: unknown) {
      toast.error(sanitizeCheckoutErrorMessage(err, "Erro ao finalizar o pedido."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        size="wide"
        className="w-full sm:max-w-lg md:max-w-xl flex flex-col p-0 bg-background border-l border-border pt-safe-modal z-50"
      >
        <SheetHeader className="px-5 py-4 bg-card border-b border-border shrink-0 text-left space-y-1">
          <SheetTitle className="text-base font-extrabold text-foreground flex items-center gap-2">
            <ShoppingBag className="size-5 text-primary" weight="bold" />
            <span>
              {completedOrder
                ? completedOrder.paymentStatus === "payment_pending_error"
                  ? "Pagamento Pendente"
                  : "Pedido Confirmado"
                : "Finalizar Pedido"}
            </span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            {store.name} · Checkout direto no aplicativo
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 pb-safe">
          {isLoading && !activeCart ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-32 w-full rounded-2xl" />
              <Skeleton className="h-32 w-full rounded-2xl" />
            </div>
          ) : isError && !activeCart ? (
            <ErrorState
              title="Erro ao carregar checkout"
              description="Não foi possível carregar os dados da sua sacola."
              onRetry={() => refetch()}
            />
          ) : completedOrder ? (
            <div className="space-y-5 py-4">
              {completedOrder.paymentStatus === "payment_pending_error" ? (
                <div className="rounded-2xl border border-warning/40 bg-warning/5 p-5 text-center space-y-3">
                  <div className="size-14 rounded-2xl bg-warning/15 text-warning-strong flex items-center justify-center mx-auto">
                    <WarningCircle className="size-8" weight="fill" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-foreground">
                      Pedido registrado · Pagamento Pendente
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Pedido #{completedOrder.shortId || completedOrder.orderToken.slice(0, 8).toUpperCase()} ·{" "}
                      <strong className="font-mono text-foreground">
                        {formatMoney(completedOrder.totalCents)}
                      </strong>
                    </p>
                    {completedOrder.paymentError && (
                      <p className="text-xs text-destructive font-medium pt-1">
                        {completedOrder.paymentError}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    disabled={isRetryingPayment}
                    onClick={() => void handleRetryPixPayment()}
                    className="w-full h-11 min-h-11 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ArrowsClockwise className={cn("size-4", isRetryingPayment && "animate-spin motion-reduce:animate-none")} />
                    <span>{isRetryingPayment ? "Gerando PIX..." : "Tentar gerar PIX novamente"}</span>
                  </Button>
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-card p-5 text-center space-y-3">
                  <div className="size-14 rounded-2xl bg-success/10 text-success flex items-center justify-center mx-auto">
                    <CheckCircle className="size-8" weight="fill" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-foreground">
                      Pedido #{completedOrder.shortId || completedOrder.orderToken.slice(0, 8).toUpperCase()}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Recebido por {store.name} no valor de{" "}
                      <strong className="font-mono text-foreground">
                        {formatMoney(completedOrder.totalCents)}
                      </strong>
                    </p>
                  </div>
                </div>
              )}

              {completedOrder.pixQrCode && (
                <div className="rounded-2xl border border-border bg-card p-4 space-y-3 text-center">
                  <div className="flex items-center justify-center gap-2 text-xs font-bold text-foreground">
                    <QrCode className="size-4 text-primary" weight="bold" />
                    <span>Pague via PIX</span>
                  </div>
                  <div className="flex justify-center">
                    <img
                      src={
                        completedOrder.pixQrCodeBase64
                          ? `data:image/png;base64,${completedOrder.pixQrCodeBase64}`
                          : generateQrCodeDataUri(completedOrder.pixQrCode)
                      }
                      alt="QR Code PIX do pedido"
                      className="size-44 rounded-xl border border-border bg-background p-2"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={completedOrder.pixQrCode}
                      aria-label="Código PIX Copia e Cola"
                      className="h-11 min-h-11 font-mono text-xs bg-muted/40"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(completedOrder.pixQrCode!);
                          toast.success("Código PIX copiado!");
                        } catch {
                          toast.error("Não foi possível copiar o código.");
                        }
                      }}
                      className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Copy className="size-4" />
                      <span>Copiar PIX</span>
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onNavigateToOrders?.();
                  }}
                  className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Ver Meus Pedidos
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="w-full h-11 min-h-11 rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Continuar no App
                </Button>
              </div>
            </div>
          ) : selectedItems.length === 0 ? (
            <div className="py-8 space-y-4 text-center">
              <EmptyState
                title={activeCart?.items?.length ? "Nenhum item selecionado" : "Sua sacola está vazia"}
                description={
                  activeCart?.items?.length
                    ? "Marque ao menos um item na sacola para concluir o pedido."
                    : `Adicione itens de ${store.name} para concluir seu pedido no aplicativo.`
                }
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  onNavigateToCatalog?.();
                }}
                className="h-11 min-h-11 px-6 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Ver Catálogo
              </Button>
            </div>
          ) : (
            <form id="app-checkout-form" onSubmit={handleSubmitOrder} className="space-y-5">
              {/* 1. Itens da Sacola */}
              <section aria-label="Itens do pedido" className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-foreground flex items-center gap-2">
                    <Package className="size-4 text-primary" weight="bold" />
                    <span>Resumo da Sacola</span>
                  </span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {selectedItemCount} {selectedItemCount === 1 ? "item" : "itens"}
                  </Badge>
                </div>
                <div className="divide-y divide-border/60">
                  {selectedItems.map((item: any) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-foreground truncate">
                        {item.qty}x {item.productTitle}
                      </span>
                      <span className="font-mono font-bold text-foreground shrink-0">
                        {formatMoney((item.priceCents || 0) * (item.qty || 1))}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* 2. Identificação */}
              <section aria-label="Dados do comprador" className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <h3 className="text-xs font-extrabold text-foreground flex items-center gap-2">
                  <User className="size-4 text-primary" weight="bold" />
                  <span>Seus Dados</span>
                </h3>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="app-chk-name" className="text-xs font-semibold">
                      Nome Completo
                    </Label>
                    <Input
                      id="app-chk-name"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Seu nome completo"
                      className="h-11 min-h-11 rounded-lg text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="app-chk-email" className="text-xs font-semibold">
                        E-mail
                      </Label>
                      <Input
                        id="app-chk-email"
                        type="email"
                        required
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="voce@email.com"
                        className="h-11 min-h-11 rounded-lg text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="app-chk-phone" className="text-xs font-semibold">
                        WhatsApp
                      </Label>
                      <Input
                        id="app-chk-phone"
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="(00) 00000-0000"
                        className="h-11 min-h-11 rounded-lg text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="app-chk-doc" className="text-xs font-semibold">
                      CPF / CNPJ (Opcional)
                    </Label>
                    <Input
                      id="app-chk-doc"
                      value={customerDocument}
                      onChange={(e) => setCustomerDocument(e.target.value)}
                      placeholder="000.000.000-00"
                      className="h-11 min-h-11 rounded-lg text-xs font-mono"
                    />
                  </div>
                </div>
              </section>

              {/* 3. Entrega ou Retirada */}
              <section aria-label="Entrega ou retirada" className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <h3 className="text-xs font-extrabold text-foreground flex items-center gap-2">
                  <Truck className="size-4 text-primary" weight="bold" />
                  <span>Recebimento</span>
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {allowDelivery && (
                    <button
                      type="button"
                      onClick={() => setShippingMethod("manual_table")}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg border text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        shippingMethod !== "pickup"
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      Entrega
                    </button>
                  )}
                  {allowPickup && (
                    <button
                      type="button"
                      onClick={() => void handleSelectPickup()}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg border text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        shippingMethod === "pickup"
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      Retirar na Loja
                    </button>
                  )}
                </div>

                {shippingMethod !== "pickup" && (
                  <div className="space-y-3 pt-2">
                    {userAddresses.length > 0 && (
                      <div className="flex items-center gap-2 overflow-x-auto scroll-area-carousel no-scrollbar pb-1">
                        {userAddresses.map((addr) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => handleSelectAddress(addr)}
                            className="h-11 min-h-11 px-3 rounded-lg border border-border bg-muted/40 text-xs font-semibold shrink-0 flex items-center gap-2 cursor-pointer hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <MapPin className="size-3.5 text-primary" />
                            <span>{addr.label || addr.street}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="app-chk-cep" className="text-xs font-semibold">
                          CEP
                        </Label>
                        <Input
                          id="app-chk-cep"
                          value={zipcode}
                          onChange={(e) => void handleCalculateCepShipping(e.target.value)}
                          placeholder="00000000"
                          className="h-11 min-h-11 rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="app-chk-street" className="text-xs font-semibold">
                          Rua / Logradouro
                        </Label>
                        <Input
                          id="app-chk-street"
                          value={street}
                          onChange={(e) => setStreet(e.target.value)}
                          placeholder="Av. Brasil"
                          className="h-11 min-h-11 rounded-lg text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="app-chk-num" className="text-xs font-semibold">
                          Número
                        </Label>
                        <Input
                          id="app-chk-num"
                          value={number}
                          onChange={(e) => setNumber(e.target.value)}
                          placeholder="123"
                          className="h-11 min-h-11 rounded-lg text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="app-chk-neigh" className="text-xs font-semibold">
                          Bairro
                        </Label>
                        <Input
                          id="app-chk-neigh"
                          value={neighborhood}
                          onChange={(e) => setNeighborhood(e.target.value)}
                          placeholder="Centro"
                          className="h-11 min-h-11 rounded-lg text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2 space-y-1">
                        <Label htmlFor="app-chk-city" className="text-xs font-semibold">
                          Cidade
                        </Label>
                        <Input
                          id="app-chk-city"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Sua cidade"
                          className="h-11 min-h-11 rounded-lg text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="app-chk-uf" className="text-xs font-semibold">
                          UF
                        </Label>
                        <Input
                          id="app-chk-uf"
                          value={stateUf}
                          onChange={(e) => setStateUf(e.target.value.toUpperCase().slice(0, 2))}
                          placeholder="SC"
                          className="h-11 min-h-11 rounded-lg text-xs uppercase"
                        />
                      </div>
                    </div>

                    {isCalculatingShipping && (
                      <p className="text-xs text-muted-foreground">Calculando opções de entrega...</p>
                    )}
                    {shippingRates.length > 0 && (
                      <div className="space-y-2">
                        {shippingRates.map((rate: any, idx: number) => {
                          const rateKey = rate.id || rate.service_name || `rate-${idx}`;
                          const active = selectedRateId === rateKey;
                          return (
                            <button
                              key={rateKey}
                              type="button"
                              onClick={async () => {
                                const nextMethod: "manual_table" | "provider" = String(
                                  rate.provider || "",
                                )
                                  .toLowerCase()
                                  .includes("melhorenvio")
                                  ? "provider"
                                  : "manual_table";
                                setShippingMethod(nextMethod);
                                setSelectedRateId(rateKey);
                                const rateCents = Number(rate.price_cents || 0);
                                setSelectedShippingCents(rateCents);
                                const shipRes = await updateCartShipping({
                                  data: {
                                    zipcode: zipcode || "00000",
                                    method: rate.service_name || rate.provider || "delivery",
                                    cents: rateCents,
                                    neighborhood: neighborhood || undefined,
                                    cartId: activeCart?.id,
                                    storeId: store.id,
                                  },
                                }).catch(() => null);
                                if (shipRes && typeof (shipRes as any).shippingCents === "number") {
                                  setSelectedShippingCents((shipRes as any).shippingCents);
                                }
                              }}
                              className={cn(
                                "w-full min-h-11 px-3 py-2 rounded-lg border flex items-center justify-between text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                active ? "border-primary bg-primary/10 font-bold" : "border-border bg-background",
                              )}
                            >
                              <span>{rate.service_name || rate.provider || "Entrega"}</span>
                              <span className="font-mono">{formatMoney(Number(rate.price_cents || 0))}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 4. Cupom & Pagamento */}
              <section aria-label="Pagamento" className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <h3 className="text-xs font-extrabold text-foreground flex items-center gap-2">
                  <CreditCard className="size-4 text-primary" weight="bold" />
                  <span>Pagamento</span>
                </h3>

                <div className="flex items-center gap-2">
                  <Input
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    placeholder="Cupom promocional"
                    aria-label="Código do cupom promocional"
                    className="h-11 min-h-11 rounded-lg text-xs uppercase"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isApplyingPromo || !promoCode.trim()}
                    onClick={() => void handleApplyCoupon()}
                    className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {isApplyingPromo ? "Aplicando..." : "Aplicar"}
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {isGatewayConfigured && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("pix")}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        paymentMethod === "pix"
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      <QrCode className="size-4" />
                      <span>PIX Instantâneo</span>
                    </button>
                  )}
                  {manualMethods.map((mm) => (
                    <button
                      key={mm.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod("manual");
                        setPaymentMethodId(mm.id);
                      }}
                      className={cn(
                        "h-11 min-h-11 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        paymentMethod === "manual" && paymentMethodId === mm.id
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground",
                      )}
                    >
                      <Receipt className="size-4" />
                      <span className="truncate">{mm.name}</span>
                    </button>
                  ))}
                  {!isGatewayConfigured && manualMethods.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod("receipt")}
                      className="h-11 min-h-11 px-3 rounded-lg border border-primary bg-primary/10 text-foreground text-xs font-bold flex items-center justify-center gap-2 cursor-pointer sm:col-span-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Receipt className="size-4" />
                      <span>Combinar no Atendimento</span>
                    </button>
                  )}
                </div>

                {paymentMethod === "pix" && requiresKycNotice && (
                  <p className="text-xs text-warning-strong bg-warning/10 border border-warning/30 rounded-lg p-3">
                    Pagamentos online via PIX exigem verificação de identidade (KYC) concluída no seu perfil. Se preferir, selecione um pagamento manual na loja.
                  </p>
                )}

                {paymentMethod === "manual" && selectedManualMethod?.instructions && (
                  <p className="text-xs text-muted-foreground bg-muted/40 border border-border rounded-lg p-3 whitespace-pre-line break-words">
                    {selectedManualMethod.instructions}
                  </p>
                )}

                <div className="space-y-1">
                  <Label htmlFor="app-chk-notes" className="text-xs font-semibold">
                    Observações do Pedido (Opcional)
                  </Label>
                  <Input
                    id="app-chk-notes"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="Instruções adicionais para a loja"
                    className="h-11 min-h-11 rounded-lg text-xs"
                  />
                </div>
              </section>
            </form>
          )}
        </div>

        {!completedOrder && selectedItems.length > 0 && (
          <div className="p-4 bg-card border-t border-border shrink-0 space-y-3 pb-safe">
            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span className="font-mono">{formatMoney(subtotalCents)}</span>
              </div>
              {shippingCents > 0 && (
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Entrega</span>
                  <span className="font-mono">{formatMoney(shippingCents)}</span>
                </div>
              )}
              {(discountCents + manualDiscountCents) > 0 && (
                <div className="flex items-center justify-between text-success font-semibold">
                  <span>Descontos</span>
                  <span className="font-mono">-{formatMoney(discountCents + manualDiscountCents)}</span>
                </div>
              )}
              {manualSurchargeCents > 0 && (
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Acréscimo</span>
                  <span className="font-mono">+{formatMoney(manualSurchargeCents)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm font-extrabold text-foreground pt-1 border-t border-border/60">
                <span>Total</span>
                <span className="font-mono text-base">{formatMoney(totalCents)}</span>
              </div>
            </div>

            <Button
              type="submit"
              form="app-checkout-form"
              disabled={isSubmitting}
              className="w-full h-11 min-h-11 rounded-lg text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isSubmitting ? "Processando..." : "Confirmar Pedido"}
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
