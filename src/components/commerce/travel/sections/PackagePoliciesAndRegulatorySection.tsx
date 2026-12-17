import React, { useState } from "react";
import { FileText, ShieldAlert, Building2, Compass, Users, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { CurrencyField } from "@/components/ui/currency-field";
import { ProposalRegulatoryNoticesSection } from "@/components/tourism/shared/ProposalRegulatoryNoticesSection";
import type { TravelPackageData } from "@/types/travel-package";

interface PackagePoliciesAndRegulatorySectionProps {
  value: Partial<TravelPackageData>;
  onChange: (next: Partial<TravelPackageData>) => void;
}

export function PackagePoliciesAndRegulatorySection({
  value,
  onChange,
}: PackagePoliciesAndRegulatorySectionProps) {
  const destinationName = value.destination?.name || "";
  const paxCount = Math.max(1, Number(value.adults_count ?? 2) + Number(value.children_count ?? 0));
  const departureDate =
    value.travel_start_date || value.departure_options?.[0]?.departure_date || null;
  const policiesCfg = value.policies_config || {};
  const portalContent = value.portal_content || {};
  const portalTips = Array.isArray(portalContent.portal_tips) ? portalContent.portal_tips : [];
  const [newTip, setNewTip] = useState("");

  const updatePolicyField = (field: string, val: string) => {
    onChange({
      ...value,
      policies_config: {
        ...policiesCfg,
        [field]: val,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground pb-2 border-b border-border/50">
          <ShieldAlert className="size-4 text-primary" />
          <span>Observações Especiais & Inteligência Regulatória</span>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-foreground flex items-center gap-2">
            <FileText className="size-3.5 text-primary" />
            <span>Observações Especiais do Pacote (Exibidas na Página e PDF)</span>
          </Label>
          <Textarea
            value={value.special_notes || ""}
            onChange={(e) => onChange({ ...value, special_notes: e.target.value })}
            placeholder="Ex: Horários de check-in às 15h e check-out às 12h. Valores sujeitos a alteração sem aviso prévio até a emissão..."
            className="text-xs bg-background min-h-20 rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-foreground">
            Nota Regulatória Personalizada (Vistos, Vacinas ou Taxas Locais)
          </Label>
          <Textarea
            value={value.regulatory_custom_note || ""}
            onChange={(e) => onChange({ ...value, regulatory_custom_note: e.target.value })}
            placeholder="Ex: Taxa de turismo municipal paga diretamente no check-in do hotel..."
            className="text-xs bg-background min-h-16 rounded-lg"
          />
        </div>
      </div>

      {/* Políticas Estruturadas por Fornecedor & Prazos */}
      <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground pb-2 border-b border-border/50">
          <Building2 className="size-4 text-primary" />
          <span>Políticas Estruturadas por Fornecedor & Prazos</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Políticas de Hotelaria (Check-in/No-Show)</Label>
            <Textarea
              value={policiesCfg.hotel_policies || ""}
              onChange={(e) => updatePolicyField("hotel_policies", e.target.value)}
              placeholder="Ex: Check-in 15h / Check-out 12h. No-show cobra 1ª diária..."
              className="text-xs bg-background min-h-16 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Políticas Aéreas (Remarcação / Bagagem)</Label>
            <Textarea
              value={policiesCfg.air_policies || ""}
              onChange={(e) => updatePolicyField("air_policies", e.target.value)}
              placeholder="Ex: Tarifa promocional não reembolsável após emissão..."
              className="text-xs bg-background min-h-16 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Políticas de Traslados & Passeios</Label>
            <Textarea
              value={policiesCfg.transfer_tour_policies || ""}
              onChange={(e) => updatePolicyField("transfer_tour_policies", e.target.value)}
              placeholder="Ex: Tolerância de 15 min no embarque de passeios regulares..."
              className="text-xs bg-background min-h-16 rounded-lg"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Taxas Locais & Menores de Idade</Label>
            <Textarea
              value={policiesCfg.minor_travel_policy || ""}
              onChange={(e) => updatePolicyField("minor_travel_policy", e.target.value)}
              placeholder="Ex: Menores desacompanhados exigem autorização judicial..."
              className="text-xs bg-background min-h-16 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/40">
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Taxas Locais no Hotel (Resort Fee / ISS)</Label>
            <Input
              value={policiesCfg.local_hotel_fees || ""}
              onChange={(e) => updatePolicyField("local_hotel_fees", e.target.value)}
              placeholder="Ex: Taxa de turismo R$ 5,00/dia paga no check-out"
              className="h-11 text-xs rounded-lg bg-background"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Prazo Limite de Emissão</Label>
            <Input
              value={policiesCfg.booking_emission_deadline || ""}
              onChange={(e) => updatePolicyField("booking_emission_deadline", e.target.value)}
              placeholder="Ex: Emissão em até 24h após confirmação do sinal"
              className="h-11 text-xs rounded-lg bg-background"
            />
          </div>
        </div>
      </div>

      {/* Regras de Acomodação Compartilhada & Portal do Viajante */}
      <div className="bg-card rounded-lg p-5 space-y-4 border border-border">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground pb-2 border-b border-border/50">
          <Users className="size-4 text-primary" />
          <span>Quarto Compartilhado & Pré-Configuração do Portal do Viajante</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/30 min-h-11">
            <div>
              <span className="text-xs font-bold text-foreground block">Permitir Quarto Compartilhado</span>
              <span className="text-xs text-muted-foreground">Passageiro solo pode dividir apto duplo</span>
            </div>
            <Switch
              checked={Boolean(value.allow_shared_rooms)}
              onCheckedChange={(checked) => onChange({ ...value, allow_shared_rooms: checked })}
              aria-label="Permitir quarto compartilhado"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-medium text-foreground">Suplemento Quarto Individual (Single)</Label>
            <CurrencyField
              value={Number(value.single_supplement_cents || 0)}
              onChange={(cents) => onChange({ ...value, single_supplement_cents: cents ?? 0 })}
              placeholder="0,00"
              className="h-11 text-xs"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-border/40">
          <Label className="text-xs font-medium text-foreground flex items-center gap-2">
            <Compass className="size-3.5 text-primary" />
            <span>Mensagem de Boas-Vindas no Portal do Viajante (Pós-Reserva)</span>
          </Label>
          <Textarea
            value={portalContent.welcome_note || ""}
            onChange={(e) =>
              onChange({
                ...value,
                portal_content: { ...portalContent, welcome_note: e.target.value },
              })
            }
            placeholder="Ex: Bem-vindo à sua viagem! Aqui você acompanha seus vouchers, horários de voo e dicas exclusivas..."
            className="text-xs bg-background min-h-16 rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-foreground">Dicas Práticas do Destino (Portal do Viajante)</Label>
          <div className="flex gap-2">
            <Input
              value={newTip}
              onChange={(e) => setNewTip(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newTip.trim()) {
                  e.preventDefault();
                  onChange({
                    ...value,
                    portal_content: {
                      ...portalContent,
                      portal_tips: [...portalTips, newTip.trim()],
                    },
                  });
                  setNewTip("");
                }
              }}
              placeholder="Ex: Levar protetor solar e adaptador de tomada padrão europeu"
              className="h-11 text-xs rounded-lg bg-background flex-1"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!newTip.trim()) return;
                onChange({
                  ...value,
                  portal_content: {
                    ...portalContent,
                    portal_tips: [...portalTips, newTip.trim()],
                  },
                });
                setNewTip("");
              }}
              className="h-11 min-h-11 px-4 text-xs font-semibold rounded-lg gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" />
              <span>Dica</span>
            </Button>
          </div>
          {portalTips.length > 0 && (
            <div className="space-y-1 pt-1">
              {portalTips.map((tip, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-muted/30 text-xs">
                  <span className="text-foreground">{tip}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      onChange({
                        ...value,
                        portal_content: {
                          ...portalContent,
                          portal_tips: portalTips.filter((_, i) => i !== idx),
                        },
                      })
                    }
                    aria-label="Remover dica"
                    className="size-11 min-h-11 min-w-11 text-destructive rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {destinationName.trim().length > 0 && (
        <ProposalRegulatoryNoticesSection
          nicheId="tourism"
          destination={destinationName}
          flights={value.flights || []}
          stayDays={Math.max(1, value.itinerary_days?.length || 7)}
          paxCount={paxCount}
          departureDate={departureDate}
          overrides={value.regulatory_overrides || null}
          customNote={value.regulatory_custom_note || null}
        />
      )}
    </div>
  );
}
