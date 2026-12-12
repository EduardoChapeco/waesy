import React, { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Plus, QrCode, Save, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { OnlinePaymentGatewaysQuickPanel } from "@/components/settings/OnlinePaymentGatewaysQuickPanel";
import { getPaymentSettings, savePaymentSettings } from "@/services/store.functions";
import { listIntegrationSettings } from "@/services/integrations.functions";
import {
  deleteManualPaymentMethod,
  listManualPaymentMethods,
  saveManualPaymentMethod,
} from "@/services/payment.functions";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function PaymentMethodsConfigPanel() {
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [processingMode, setProcessingMode] = useState<"platform_gateway" | "direct_store">("platform_gateway");
  const [pixKey, setPixKey] = useState("");
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [methods, setMethods] = useState<any[]>([]);

  const [newName, setNewName] = useState("");
  const [newInstructions, setNewInstructions] = useState("");
  const [newDiscount, setNewDiscount] = useState("0");

  const loadData = async () => {
    try {
      const [paySettings, manualList, intList] = await Promise.all([
        getPaymentSettings().catch(() => null),
        listManualPaymentMethods().catch(() => []),
        listIntegrationSettings().catch(() => []),
      ]);
      if (paySettings) {
        if ((paySettings as any).payment_processing_mode === "direct_store") {
          setProcessingMode("direct_store");
        }
        setPixKey((paySettings as any).pix_key || "");
        setPaymentInstructions((paySettings as any).payment_instructions || "");
      }
      setMethods(Array.isArray(manualList) ? manualList : []);
      setIntegrations(Array.isArray(intList) ? intList : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSavePixAndMode = async () => {
    setSavingSettings(true);
    try {
      await savePaymentSettings({
        data: {
          payment_processing_mode: processingMode,
          pix_key: pixKey.trim(),
          payment_instructions: paymentInstructions.trim(),
        },
      });
      toast.success("Configurações de recebimento salvas com sucesso.");
    } catch (e: any) {
      toast.error(e?.message || "Erro ao salvar configurações de recebimento.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddMethod = async () => {
    if (newName.trim().length < 2) {
      toast.error("Informe o nome da forma de pagamento.");
      return;
    }
    try {
      await saveManualPaymentMethod({
        data: {
          name: newName.trim(),
          instructions: newInstructions.trim(),
          surcharge_percentage: 0,
          discount_percentage: Math.max(0, Math.min(50, Number(newDiscount) || 0)),
          is_active: true,
        },
      });
      setNewName("");
      setNewInstructions("");
      setNewDiscount("0");
      toast.success("Forma de pagamento adicionada.");
      await loadData();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao adicionar forma de pagamento.");
    }
  };

  const handleToggleMethod = async (m: any) => {
    try {
      await saveManualPaymentMethod({
        data: {
          id: m.id,
          name: m.name,
          instructions: m.instructions || "",
          surcharge_percentage: m.surcharge_percentage || 0,
          discount_percentage: m.discount_percentage || 0,
          is_active: !m.is_active,
        },
      });
      await loadData();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao atualizar forma de pagamento.");
    }
  };

  const handleDeleteMethod = async (id: string) => {
    try {
      await deleteManualPaymentMethod({ data: { id } });
      toast.success("Forma de pagamento removida.");
      await loadData();
    } catch (e: any) {
      toast.error(e?.message || "Erro ao remover forma de pagamento.");
    }
  };

  if (loading) {
    return (
      <div className="p-6 rounded-2xl border border-border bg-card text-xs text-muted-foreground">
        Carregando formas de recebimento e gateways...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Bloco 1: Modalidade de Recebimento & Gateways */}
      <div className="p-6 rounded-2xl border border-border bg-card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/50">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <CreditCard className="size-4 text-primary" />
              <span>Formas de Recebimento &amp; Gateway</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Configure Pix direto, gateways online (Asaas, Mercado Pago, Stripe, Pagar.me) e condições de pagamento.
            </p>
          </div>
          <Button
            type="button"
            onClick={handleSavePixAndMode}
            disabled={savingSettings}
            className="h-11 min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
          >
            <Save className="size-4" />
            <span>{savingSettings ? "Salvando..." : "Salvar Recebimento"}</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setProcessingMode("platform_gateway")}
            className={cn(
              "rounded-xl border p-4 cursor-pointer transition-colors text-left space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              processingMode === "platform_gateway"
                ? "border-primary bg-primary/5 ring-1 ring-primary"
                : "border-border/70 hover:border-border",
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Pagamentos Online &amp; Gateway (APIs)</span>
              {processingMode === "platform_gateway" && <CheckCircle2 className="size-4 text-primary" />}
            </div>
            <p className="text-xs text-muted-foreground">
              Pix automático, cartão de crédito online e boleto via Asaas, Mercado Pago, Pagar.me ou Stripe.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setProcessingMode("direct_store")}
            className={cn(
              "rounded-xl border p-4 cursor-pointer transition-colors text-left space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              processingMode === "direct_store"
                ? "border-primary bg-primary/5 ring-1 ring-primary"
                : "border-border/70 hover:border-border",
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Cobrança Direta da Empresa</span>
              {processingMode === "direct_store" && <CheckCircle2 className="size-4 text-primary" />}
            </div>
            <p className="text-xs text-muted-foreground">
              Chave Pix direta da empresa sem taxas intermediárias e recebimento presencial/combinado.
            </p>
          </button>
        </div>

        {processingMode === "platform_gateway" && (
          <OnlinePaymentGatewaysQuickPanel initialIntegrations={integrations} />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-border/40">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-foreground flex items-center gap-1">
              <QrCode className="size-3.5 text-primary" />
              <span>Chave Pix da Empresa</span>
            </Label>
            <Input
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder="CPF, CNPJ, E-mail, Telefone ou Chave Aleatória"
              className="h-11 min-h-11 text-xs rounded-xl font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-foreground">Instruções de Pagamento (Checkout &amp; Recibos)</Label>
            <Input
              value={paymentInstructions}
              onChange={(e) => setPaymentInstructions(e.target.value)}
              placeholder="Ex: Envie o comprovante no WhatsApp ou pague na entrega."
              className="h-11 min-h-11 text-xs rounded-xl"
            />
          </div>
        </div>
      </div>

      {/* Bloco 2: Formas de Pagamento Ativas (Sincronizadas com Onboarding, Checkout, PDV e App Próprio) */}
      <div className="p-6 rounded-2xl border border-border bg-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">
              Métodos de Pagamento Habilitados ({methods.length})
            </h3>
            <p className="text-xs text-muted-foreground">
              Sincronizados automaticamente com Onboarding, Checkout, PDV e App Próprio.
            </p>
          </div>
        </div>

        {methods.length > 0 && (
          <div className="divide-y divide-border/50 border border-border/60 rounded-xl bg-background">
            {methods.map((m) => (
              <div key={m.id} className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-foreground truncate">{m.name}</span>
                    <Badge variant={m.is_active ? "default" : "secondary"} className="text-2xs">
                      {m.is_active ? "Ativo" : "Inativo"}
                    </Badge>
                    {Number(m.discount_percentage) > 0 && (
                      <Badge variant="outline" className="text-2xs">
                        -{m.discount_percentage}% desconto
                      </Badge>
                    )}
                  </div>
                  {m.instructions && (
                    <p className="text-2xs text-muted-foreground truncate">{m.instructions}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch checked={Boolean(m.is_active)} onCheckedChange={() => handleToggleMethod(m)} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDeleteMethod(m.id)}
                    aria-label={`Remover ${m.name}`}
                    className="h-11 w-11 min-h-11 text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome (ex: Pix Instantâneo)"
            className="h-11 min-h-11 rounded-xl text-xs"
          />
          <Input
            value={newInstructions}
            onChange={(e) => setNewInstructions(e.target.value)}
            placeholder="Instruções para o cliente"
            className="h-11 min-h-11 rounded-xl text-xs sm:col-span-2"
          />
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={0}
              max={50}
              value={newDiscount}
              onChange={(e) => setNewDiscount(e.target.value)}
              placeholder="% Desc."
              className="h-11 min-h-11 w-24 rounded-xl text-xs"
            />
            <Button
              type="button"
              onClick={handleAddMethod}
              className="h-11 min-h-11 flex-1 rounded-xl text-xs font-semibold gap-1 cursor-pointer"
            >
              <Plus className="size-4" />
              <span>Adicionar</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
