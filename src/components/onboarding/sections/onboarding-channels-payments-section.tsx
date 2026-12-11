import React from "react";
import { CheckCircle2, CreditCard, Layers, MessageSquare, QrCode } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  COMMERCIAL_MODULE_CATALOG,
  STORE_PLANS,
  type CommercialModuleId,
  type StorePlanTier,
} from "@/lib/architecture/module-plan-governance";
import { getUnifiedNicheSpec } from "@/lib/niches/niche-ssot";
import { cn } from "@/lib/utils";

export interface OnboardingPaymentConfigState {
  acceptedMethods: string[];
  pixKey: string;
  pixKeyType: "cpf_cnpj" | "email" | "phone" | "random";
  maxInstallments: number;
  pixDiscountPct: number;
  gatewayProvider: "waesy_integrated" | "mercado_pago" | "stripe" | "asaas" | "manual";
}

export interface OnboardingChannelsConfigState {
  enableWhatsapp: boolean;
  enableInstagram: boolean;
  enableEmail: boolean;
}

interface OnboardingChannelsPaymentsSectionProps {
  niche: string;
  selectedPlan: StorePlanTier;
  selectedModules: string[];
  onSelectedModulesChange: (next: string[]) => void;
  paymentConfig: OnboardingPaymentConfigState;
  onPaymentConfigChange: (next: OnboardingPaymentConfigState) => void;
  channelsConfig: OnboardingChannelsConfigState;
  onChannelsConfigChange: (next: OnboardingChannelsConfigState) => void;
  isCondoModel: boolean;
  detectedPixSource?: boolean;
}

const PAYMENT_OPTIONS = [
  { id: "pix", label: "Pix Instantâneo" },
  { id: "credit_card", label: "Cartão de Crédito" },
  { id: "debit_card", label: "Cartão de Débito" },
  { id: "boleto", label: "Boleto / Carnê" },
  { id: "payment_link", label: "Link de Pagamento" },
  { id: "cash", label: "Dinheiro no Local" },
  { id: "salon_partner_split", label: "Split Salão-Parceiro" },
];

export function OnboardingChannelsPaymentsSection({
  niche,
  selectedPlan,
  selectedModules,
  onSelectedModulesChange,
  paymentConfig,
  onPaymentConfigChange,
  channelsConfig,
  onChannelsConfigChange,
  isCondoModel,
  detectedPixSource,
}: OnboardingChannelsPaymentsSectionProps) {
  const nicheSpec = getUnifiedNicheSpec(niche);
  const planIncluded = new Set<string>(STORE_PLANS[selectedPlan].includedModules);
  const compatibleModules = (Object.keys(COMMERCIAL_MODULE_CATALOG) as CommercialModuleId[])
    .map((id) => COMMERCIAL_MODULE_CATALOG[id])
    .filter(
      (mod) =>
        mod.applicableVerticals === "all" || mod.applicableVerticals.includes(nicheSpec.macroVertical),
    );

  const toggleModule = (modId: string) => {
    if (selectedModules.includes(modId)) {
      onSelectedModulesChange(selectedModules.filter((m) => m !== modId));
    } else {
      onSelectedModulesChange([...selectedModules, modId]);
    }
  };

  const togglePaymentMethod = (methodId: string) => {
    const exists = paymentConfig.acceptedMethods.includes(methodId);
    const nextMethods = exists
      ? paymentConfig.acceptedMethods.filter((m) => m !== methodId)
      : [...paymentConfig.acceptedMethods, methodId];
    onPaymentConfigChange({ ...paymentConfig, acceptedMethods: nextMethods });
  };

  return (
    <div className="pt-4 border-t border-border/50 space-y-6">
      {/* 1. Seletor Visual de Módulos do Nicho */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="size-4 text-primary" />
          <span className="text-xs font-semibold text-foreground">
            Módulos Ativados para {nicheSpec.label}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {compatibleModules.map((mod) => {
            const isIncluded = planIncluded.has(mod.id);
            const isSelected = selectedModules.includes(mod.id) || isIncluded;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => toggleModule(mod.id)}
                className={cn(
                  "min-h-11 p-3 rounded-xl border text-left transition-colors cursor-pointer flex items-start justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "border-primary bg-primary/5"
                    : "border-border/70 bg-background hover:bg-muted/40",
                )}
              >
                <div className="min-w-0 space-y-1">
                  <span className="text-xs font-semibold text-foreground block truncate">{mod.name}</span>
                  <span className="text-2xs text-muted-foreground block truncate">{mod.tagline}</span>
                </div>
                <Badge variant={isIncluded ? "default" : "outline"} className="text-2xs shrink-0">
                  {isIncluded ? "Incluso" : "Add-on"}
                </Badge>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Canais de Atendimento & OAuth */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="size-4 text-primary" />
          <span className="text-xs font-semibold text-foreground">
            Canais Conectados na Operação
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="min-h-11 px-3 py-2 rounded-xl border border-border/70 bg-background flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-foreground">WhatsApp Talk</span>
            <Switch
              checked={channelsConfig.enableWhatsapp}
              onCheckedChange={(v) => onChannelsConfigChange({ ...channelsConfig, enableWhatsapp: v })}
            />
          </label>
          <label className="min-h-11 px-3 py-2 rounded-xl border border-border/70 bg-background flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-foreground">Instagram / Meta</span>
            <Switch
              checked={channelsConfig.enableInstagram}
              onCheckedChange={(v) => onChannelsConfigChange({ ...channelsConfig, enableInstagram: v })}
            />
          </label>
          <label className="min-h-11 px-3 py-2 rounded-xl border border-border/70 bg-background flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-foreground">E-mail Comercial</span>
            <Switch
              checked={channelsConfig.enableEmail}
              onCheckedChange={(v) => onChannelsConfigChange({ ...channelsConfig, enableEmail: v })}
            />
          </label>
        </div>
      </div>

      {/* 3. Formas de Pagamento, Pix & Gateway */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CreditCard className="size-4 text-primary" />
            <span className="text-xs font-semibold text-foreground">
              Formas de Pagamento &amp; Gateway
            </span>
          </div>
          {detectedPixSource && (
            <Badge variant="secondary" className="text-2xs gap-1">
              <CheckCircle2 className="size-3 text-primary" />
              <span>Detectado da sua presença digital</span>
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {PAYMENT_OPTIONS.filter((opt) => isCondoModel || opt.id !== "salon_partner_split").map((opt) => {
            const active = paymentConfig.acceptedMethods.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => togglePaymentMethod(opt.id)}
                className={cn(
                  "h-11 min-h-11 px-3 rounded-xl border text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border/70 bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 space-y-1">
            <label className="text-2xs font-medium text-muted-foreground flex items-center gap-1">
              <QrCode className="size-3.5 text-primary" />
              <span>Chave Pix de Recebimento</span>
            </label>
            <Input
              value={paymentConfig.pixKey}
              onChange={(e) => onPaymentConfigChange({ ...paymentConfig, pixKey: e.target.value })}
              placeholder="CPF, CNPJ, E-mail ou Celular"
              className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="space-y-1">
            <label className="text-2xs font-medium text-muted-foreground">
              Parcelas Máx. (Cartão)
            </label>
            <Input
              type="number"
              min={1}
              max={24}
              value={paymentConfig.maxInstallments}
              onChange={(e) =>
                onPaymentConfigChange({
                  ...paymentConfig,
                  maxInstallments: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                })
              }
              className="h-11 min-h-11 rounded-xl text-base md:text-sm focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
