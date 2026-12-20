import React, { useState } from "react";
import { toast } from "sonner";
import { Save, ShieldCheck, Sliders, Lock, Store, Smartphone, Monitor, Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyField } from "@/components/ui/currency-field";
import { NumericField } from "@/components/ui/numeric-field";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  type GlobalPaymentPolicy,
  type PaymentChannel,
  type PaymentMethodCode,
} from "@/lib/pricing/payment-policy";
import { saveGlobalPaymentPolicy } from "@/services/store.functions";

const CHANNELS: Array<{ id: PaymentChannel; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "online_store", label: "Vitrine Online / Checkout", icon: Store },
  { id: "app_pwa", label: "App Oficial", icon: Smartphone },
  { id: "pdv", label: "PDV / Balcão", icon: Monitor },
  { id: "proposal_crm", label: "Agendamento, WhatsApp & Propostas", icon: Briefcase },
];

const METHOD_LABELS: Record<PaymentMethodCode, string> = {
  pix: "PIX",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  boleto: "Boleto Bancário",
  carne: "Carnê da Loja",
  financing: "Financiamento",
  cash: "Dinheiro",
  bank_transfer: "Transferência Bancária",
  payment_link: "Link de Pagamento",
  deposit_and_balance: "Sinal Antecipado + Saldo",
};

interface GlobalPaymentPolicyPanelProps {
  initialPolicy: GlobalPaymentPolicy;
  onSaved?: (policy: GlobalPaymentPolicy) => void;
}

export function GlobalPaymentPolicyPanel({
  initialPolicy,
  onSaved,
}: GlobalPaymentPolicyPanelProps) {
  const [policy, setPolicy] = useState<GlobalPaymentPolicy>(initialPolicy);
  const [activeChannel, setActiveChannel] = useState<PaymentChannel>("online_store");
  const [isSaving, setIsSaving] = useState(false);

  const channelData = policy.channels[activeChannel];

  const updateMethod = (
    method: PaymentMethodCode,
    patch: Partial<GlobalPaymentPolicy["channels"][PaymentChannel]["methods"][PaymentMethodCode]>,
  ) => {
    setPolicy((prev) => ({
      ...prev,
      channels: {
        ...prev.channels,
        [activeChannel]: {
          ...prev.channels[activeChannel],
          methods: {
            ...prev.channels[activeChannel].methods,
            [method]: {
              ...prev.channels[activeChannel].methods[method],
              ...patch,
            },
          },
        },
      },
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await saveGlobalPaymentPolicy({ data: policy });
      toast.success("Política global de pagamentos salva e propagada para todos os canais.");
      if (onSaved && res?.policy) onSaved(res.policy);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar política global de pagamentos.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho & Botão Primário */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <Sliders className="size-4 text-primary" />
            <span>Central Global de Pagamentos e Canais</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Fonte única de regras. Todos os checkouts, PDV, pacotes, grupos e vendedores obedecem estes limites no servidor.
          </p>
        </div>
        <Button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Save className="size-4" />
          <span>{isSaving ? "Salvando..." : "Salvar Política Global"}</span>
        </Button>
      </div>

      {/* Seletor de Canal */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {CHANNELS.map((ch) => {
          const Icon = ch.icon;
          const isSelected = activeChannel === ch.id;
          const enabled = policy.channels[ch.id].enabled;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => setActiveChannel(ch.id)}
              className={cn(
                "p-3 rounded-lg border text-left transition-colors min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                isSelected
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground flex items-center gap-2">
                  <Icon className="size-4 text-primary" />
                  <span>{ch.label}</span>
                </span>
                <span className={cn("text-2xs font-mono", enabled ? "text-emerald-600" : "text-muted-foreground")}>
                  {enabled ? "Ativo" : "Pausado"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Matriz de Meios do Canal Ativo */}
      <div className="p-5 rounded-lg border border-border bg-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/50">
          <h3 className="text-sm font-bold text-foreground">
            Meios e Limites — {CHANNELS.find((c) => c.id === activeChannel)?.label}
          </h3>
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none min-h-11">
            <input
              type="checkbox"
              checked={channelData.enabled}
              onChange={(e) =>
                setPolicy((prev) => ({
                  ...prev,
                  channels: {
                    ...prev.channels,
                    [activeChannel]: {
                      ...prev.channels[activeChannel],
                      enabled: e.target.checked,
                    },
                  },
                }))
              }
              className="size-4 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-primary"
            />
            <span>Canal Habilitado</span>
          </label>
        </div>

        <div className="space-y-3">
          {(Object.keys(METHOD_LABELS) as PaymentMethodCode[]).map((code) => {
            const rule = channelData.methods[code];
            return (
              <div
                key={code}
                className="p-3 rounded-lg border border-border/60 bg-background space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer select-none min-h-11">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => updateMethod(code, { enabled: e.target.checked })}
                      className="size-4 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-primary"
                    />
                    <span>{METHOD_LABELS[code]}</span>
                  </label>
                  <span className="text-2xs font-mono text-muted-foreground">
                    {rule.enabled ? `Até ${rule.max_installments}x · Desc. máx ${(rule.max_discount_bps / 100).toFixed(1)}%` : "Bloqueado neste canal"}
                  </span>
                </div>

                {rule.enabled && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/40">
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Parcelas Máx.</Label>
                      <NumericField
                        min={1}
                        max={36}
                        fallbackValue={1}
                        value={rule.max_installments}
                        onChange={(maxInst) => {
                          updateMethod(code, {
                            max_installments: maxInst,
                            interest_free_installments: Math.min(rule.interest_free_installments, maxInst),
                          });
                        }}
                        aria-label="Parcelas Máximas"
                        className="h-11 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Sem Juros Até</Label>
                      <NumericField
                        min={0}
                        max={rule.max_installments}
                        fallbackValue={0}
                        value={rule.interest_free_installments}
                        onChange={(val) =>
                          updateMethod(code, {
                            interest_free_installments: Math.min(rule.max_installments, val),
                          })
                        }
                        aria-label="Parcelas sem juros até"
                        className="h-11 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Desconto Máx. (%)</Label>
                      <NumericField
                        min={0}
                        max={50}
                        step={0.5}
                        allowDecimal
                        precision={2}
                        fallbackValue={0}
                        suffix="%"
                        value={Number((rule.max_discount_bps / 100).toFixed(2))}
                        onChange={(val) =>
                          updateMethod(code, {
                            max_discount_bps: Math.min(5000, Math.max(0, Math.round(val * 100))),
                          })
                        }
                        aria-label="Desconto Máximo (%)"
                        className="h-11 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-2xs text-muted-foreground">Parcela Mín. (R$)</Label>
                      <CurrencyField
                        entryMode="free"
                        value={rule.min_installment_cents}
                        onChange={(val) =>
                          updateMethod(code, {
                            min_installment_cents: Math.max(0, val ?? 0),
                          })
                        }
                        aria-label="Parcela Mínima (R$)"
                        className="h-11 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Governança de Vendedores + Sinal/Embarque + Onboarding */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-lg border border-border bg-card space-y-4">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Lock className="size-4 text-primary" />
            <span>Governança de Vendedores</span>
          </h3>
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none min-h-11">
              <input
                type="checkbox"
                checked={policy.seller_governance.allow_seller_discount_override}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    seller_governance: {
                      ...prev.seller_governance,
                      allow_seller_discount_override: e.target.checked,
                    },
                  }))
                }
                className="size-4 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-primary"
              />
              <span>Permitir desconto extra pelo vendedor até o teto abaixo</span>
            </label>
            <div className="space-y-1">
              <Label className="text-2xs text-muted-foreground">Teto Máximo de Desconto do Vendedor (%)</Label>
              <NumericField
                min={0}
                max={20}
                step={0.5}
                allowDecimal
                precision={2}
                fallbackValue={0}
                suffix="%"
                value={Number((policy.seller_governance.seller_max_discount_bps / 100).toFixed(2))}
                onChange={(val) =>
                  setPolicy((prev) => ({
                    ...prev,
                    seller_governance: {
                      ...prev.seller_governance,
                      seller_max_discount_bps: Math.min(2000, Math.max(0, Math.round(val * 100))),
                    },
                  }))
                }
                className="h-11 w-32 text-xs font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none min-h-11">
              <input
                type="checkbox"
                checked={policy.onboarding_requirements.require_cpf_on_checkout}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    onboarding_requirements: {
                      ...prev.onboarding_requirements,
                      require_cpf_on_checkout: e.target.checked,
                    },
                  }))
                }
                className="size-4 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-primary"
              />
              <span>Exigir CPF obrigatório no checkout (validado no servidor)</span>
            </label>
          </div>
        </div>

        <div className="p-5 rounded-lg border border-border bg-card space-y-4">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <span>Sinal Antecipado & Quitação até Embarque</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-2xs text-muted-foreground">Sinal Padrão (%)</Label>
              <NumericField
                min={5}
                max={90}
                fallbackValue={30}
                suffix="%"
                value={Math.round(policy.deposit_policy.default_deposit_bps / 100)}
                onChange={(val) =>
                  setPolicy((prev) => ({
                    ...prev,
                    deposit_policy: {
                      ...prev.deposit_policy,
                      default_deposit_bps: Math.min(9000, Math.max(500, Math.round(val * 100))),
                    },
                  }))
                }
                aria-label="Sinal Padrão (%)"
                className="h-11 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-2xs text-muted-foreground">Antecedência antes do embarque (dias)</Label>
              <NumericField
                min={0}
                max={180}
                fallbackValue={0}
                value={policy.deposit_policy.default_balance_deadline_days}
                onChange={(val) =>
                  setPolicy((prev) => ({
                    ...prev,
                    deposit_policy: {
                      ...prev.deposit_policy,
                      default_balance_deadline_days: Math.min(180, Math.max(0, val)),
                    },
                  }))
                }
                aria-label="Antecedência antes do embarque (dias)"
                className="h-11 text-xs font-mono"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none min-h-11">
            <input
              type="checkbox"
              checked={policy.deposit_policy.require_full_payment_before_departure}
              onChange={(e) =>
                setPolicy((prev) => ({
                  ...prev,
                  deposit_policy: {
                    ...prev.deposit_policy,
                    require_full_payment_before_departure: e.target.checked,
                  },
                }))
              }
              className="size-4 rounded border-border text-primary focus-visible:ring-2 focus-visible:ring-primary"
            />
            <span>Exigir quitação total (entrada + saldo) até a data do embarque</span>
          </label>
        </div>
      </div>
    </div>
  );
}
