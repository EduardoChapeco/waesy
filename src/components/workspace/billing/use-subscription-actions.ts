import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { cancelPendingPlanUpgrade, requestStorePlanCheckout } from "@/services/store-modules.functions";
import { initiateStoreInvoicePayment } from "@/services/invoices.functions";
import { INITIAL_PAYMENT_MODAL_STATE, type PaymentModalState } from "./SubscriptionPaymentModal";

export function useSubscriptionActions(storeId: string, billingCycle: "monthly" | "annual") {
  const router = useRouter();
  const [checkoutBusyKey, setCheckoutBusyKey] = useState<string | null>(null);
  const [cancellingUpgrade, setCancellingUpgrade] = useState(false);
  const [paymentModal, setPaymentModal] = useState<PaymentModalState>(INITIAL_PAYMENT_MODAL_STATE);

  const handlePayExistingInvoice = async (inv: any) => {
    setCheckoutBusyKey(`inv_${inv.id}`);
    try {
      const res = await initiateStoreInvoicePayment({
        data: { invoiceId: inv.id, method: "pix" },
      });
      setPaymentModal({
        open: true,
        invoiceId: res.invoiceId,
        title: inv.description || "Fatura de Assinatura",
        amountCents: res.amountCents,
        status: res.status,
        pixQrCodeBase64: res.pixQrCodeBase64,
        pixCopyPaste: res.pixCopyPaste,
        pixKey: res.pixKey,
        beneficiaryName: res.beneficiaryName,
        gatewayMessage: res.gatewayMessage || null,
      });
      if (res.status === "paid") {
        toast.success("Pagamento confirmado e plano ativado!");
        await router.invalidate();
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao iniciar pagamento da fatura.");
    } finally {
      setCheckoutBusyKey(null);
    }
  };

  const handleStartCheckout = async (params: {
    targetType: "tier" | "vertical" | "addon";
    targetId: string;
    title: string;
  }) => {
    const busyKey = `${params.targetType}_${params.targetId}`;
    setCheckoutBusyKey(busyKey);
    try {
      const res = await requestStorePlanCheckout({
        data: {
          storeId,
          targetType: params.targetType,
          targetId: params.targetId,
          billingCycle,
          paymentMethod: "pix",
        },
      });
      if (res.status === "paid") {
        toast.success(res.gatewayMessage || "Pagamento confirmado! Plano e módulos ativados.");
        await router.invalidate();
        return;
      }
      setPaymentModal({
        open: true,
        invoiceId: res.invoiceId,
        title: res.description || params.title,
        amountCents: res.amountCents,
        status: res.status === "failed" ? "failed" : "pending",
        pixQrCodeBase64: res.pixQrCodeBase64,
        pixCopyPaste: res.pixCopyPaste,
        pixKey: res.pixKey,
        beneficiaryName: res.beneficiaryName,
        gatewayMessage: res.gatewayMessage || null,
      });
      await router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao gerar checkout do plano.");
    } finally {
      setCheckoutBusyKey(null);
    }
  };

  const handleCancelPendingUpgrade = async () => {
    setCancellingUpgrade(true);
    try {
      await cancelPendingPlanUpgrade({ data: { storeId } });
      toast.success("Solicitação pendente cancelada.");
      await router.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao cancelar solicitação.");
    } finally {
      setCancellingUpgrade(false);
    }
  };

  return {
    checkoutBusyKey,
    cancellingUpgrade,
    paymentModal,
    setPaymentModal,
    handlePayExistingInvoice,
    handleStartCheckout,
    handleCancelPendingUpgrade,
  };
}
