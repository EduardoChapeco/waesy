import React, { useMemo } from "react";
import { Coins, Layers, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CurrencyField } from "@/components/ui/currency-field";
import { ProposalInternalPricingPanel } from "@/components/tourism/studio/ProposalInternalPricingPanel";
import { calculateInternalProposalPricing } from "@/lib/travel-pricing";
import type { TravelPackageData, TravelPackageOption } from "@/types/travel-package";

interface PackageCommercialIntelligenceSectionProps {
  value: Partial<TravelPackageData>;
  onChange: (next: Partial<TravelPackageData>) => void;
  priceCents: number;
  onPriceChange?: (cents: number) => void;
}

export function PackageCommercialIntelligenceSection({
  value,
  onChange,
  priceCents,
  onPriceChange,
}: PackageCommercialIntelligenceSectionProps) {
  const options: TravelPackageOption[] = Array.isArray(value.options) ? value.options : [];
  const currency = value.currency || "BRL";

  const internalPricing = useMemo(() => {
    if (value.internal_pricing) return value.internal_pricing;
    return calculateInternalProposalPricing({
      pricingSource: "manual_gross",
      farePricingMode: "gross",
      operatorTablePriceCents: priceCents || 0,
      supplierNetCents: Math.round((priceCents || 0) * 0.88),
      taxesAndFeesCents: Number(value.boarding_tax_cents || 0) + Number(value.other_taxes_cents || 0),
      embeddedCommissionPct: 12,
      agencyMarkupOverPct: 0,
      agencyServiceFeeCents: 0,
      discounts: [],
    });
  }, [value.internal_pricing, priceCents, value.boarding_tax_cents, value.other_taxes_cents]);

  return (
    <div className="space-y-6">
      {/* Moeda, Câmbio & Taxas Detalhadas */}
      <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
            <Coins className="size-4 text-primary" />
            <span>Moeda, Câmbio, Taxas & Descontos</span>
          </div>
          <Badge variant="outline" className="text-xs font-mono">
            {currency}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Moeda de Referência</Label>
            <Select
              value={currency}
              onValueChange={(val: "BRL" | "USD" | "EUR") => onChange({ ...value, currency: val })}
            >
              <SelectTrigger className="h-11 rounded-lg text-xs bg-background focus-visible:ring-2 focus-visible:ring-ring">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BRL">Real (BRL)</SelectItem>
                <SelectItem value="USD">Dólar (USD)</SelectItem>
                <SelectItem value="EUR">Euro (EUR)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Câmbio Turismo</Label>
            <Input
              type="number"
              step="0.01"
              disabled={currency === "BRL"}
              value={value.exchange_rate ?? ""}
              onChange={(e) =>
                onChange({
                  ...value,
                  exchange_rate: e.target.value ? Number(e.target.value) : null,
                })
              }
              placeholder={currency === "BRL" ? "1.00 (BRL)" : "Ex: 5.85"}
              className="h-11 rounded-lg text-xs bg-background font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Taxa de Embarque</Label>
            <CurrencyField
              value={Number(value.boarding_tax_cents || 0)}
              onChange={(cents) => onChange({ ...value, boarding_tax_cents: cents ?? 0 })}
              placeholder="0,00"
              className="h-11 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Outras Taxas / IOF</Label>
            <CurrencyField
              value={Number(value.other_taxes_cents || 0)}
              onChange={(cents) => onChange({ ...value, other_taxes_cents: cents ?? 0 })}
              placeholder="0,00"
              className="h-11 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Desconto Aplicado</Label>
            <CurrencyField
              value={Number(value.discount_cents || 0)}
              onChange={(cents) => onChange({ ...value, discount_cents: cents ?? 0 })}
              placeholder="0,00"
              className="h-11 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Precificação Interna, Markup & Margem (Igual ao Editor de Propostas) */}
      <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50 flex-wrap">
          <div className="text-xs font-bold uppercase tracking-wider text-foreground">
            Precificação Interna, Custo Net/Gross, Markup & Margem
          </div>
          {onPriceChange && internalPricing.final_selling_price_cents > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onPriceChange(internalPricing.final_selling_price_cents)}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              Aplicar Total Calculado ao Preço do Pacote
            </Button>
          )}
        </div>

        <ProposalInternalPricingPanel
          value={internalPricing}
          onChange={(nextPricing) => onChange({ ...value, internal_pricing: nextPricing })}
          isManagerOrOwner={true}
        />
      </div>

      {/* Opções Comparativas de Pacote (Econômico / Conforto / Luxo) */}
      <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
            <Layers className="size-4 text-primary" />
            <span>Opções Comparativas do Pacote ({options.length})</span>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              onChange({
                ...value,
                options: [
                  ...options,
                  {
                    id: `pkg-opt-${Date.now()}`,
                    name: `Opção ${options.length + 1}`,
                    badge: options.length === 0 ? "Mais Popular" : "Categoria Superior",
                    hotel_name: value.resort?.name || "",
                    hotel_stars: 4,
                    room_type: "Standard Duplo",
                    board_basis: value.resort?.meal_plan || "Café da Manhã",
                    price_cents: priceCents || 0,
                  },
                ],
              })
            }
            className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Nova Opção</span>
          </Button>
        </div>

        {options.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Crie opções lado a lado (ex: Categoria Standard vs Resort 5 Estrelas) para o cliente escolher na página do pacote.
          </p>
        ) : (
          <div className="space-y-3">
            {options.map((opt, idx) => (
              <div key={opt.id || idx} className="p-3 rounded-lg bg-muted/30 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Star className="size-4 text-primary" />
                    <span className="text-xs font-bold text-foreground">Opção {idx + 1}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      onChange({ ...value, options: options.filter((_, i) => i !== idx) })
                    }
                    aria-label="Remover opção"
                    className="size-11 min-h-11 min-w-11 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input
                    placeholder="Nome (Ex: Opção Ouro)"
                    value={opt.name}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        options: options.map((o, i) => (i === idx ? { ...o, name: e.target.value } : o)),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    placeholder="Selo (Ex: Recomendado)"
                    value={opt.badge || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        options: options.map((o, i) => (i === idx ? { ...o, badge: e.target.value } : o)),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <CurrencyField
                    value={Number(opt.price_cents || 0)}
                    onChange={(cents) =>
                      onChange({
                        ...value,
                        options: options.map((o, i) =>
                          i === idx ? { ...o, price_cents: cents ?? 0, price_per_person_cents: cents ?? 0 } : o,
                        ),
                      })
                    }
                    placeholder="Valor da opção"
                    className="h-11 text-xs"
                  />
                  <Input
                    placeholder="Hotel / Resort desta opção"
                    value={opt.hotel_name || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        options: options.map((o, i) => (i === idx ? { ...o, hotel_name: e.target.value } : o)),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    placeholder="Tipo de Quarto"
                    value={opt.room_type || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        options: options.map((o, i) => (i === idx ? { ...o, room_type: e.target.value } : o)),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                  <Input
                    placeholder="Regime (Ex: All Inclusive)"
                    value={opt.board_basis || ""}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        options: options.map((o, i) => (i === idx ? { ...o, board_basis: e.target.value } : o)),
                      })
                    }
                    className="h-11 text-xs rounded-lg bg-background"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
