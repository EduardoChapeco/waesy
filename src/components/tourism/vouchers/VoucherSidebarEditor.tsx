import React, { useState } from "react";
import {
  Building2,
  Calendar,
  Car,
  Compass,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Palette,
  Phone,
  Plane,
  Plus,
  ShieldCheck,
  Ticket,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ImageUpload } from "@/components/ui/image-upload";
import { MediaGalleryField } from "@/components/ui/media-gallery-field";
import {
  BRAND_COLOR_PRESETS,
  CANVAS_BG_PRESETS,
  FONT_PRESET_OPTIONS,
} from "@/lib/tourism/proposal-theme-palettes";
import { createAndLinkTripForVoucher } from "@/services/travel-vouchers.functions";
import { toast } from "sonner";
import type { ProposalMediaItem } from "@/lib/tourism/proposal-normalization";
import {
  VOUCHER_TYPE_LABELS,
  type VoucherHeroLayout,
  type VoucherPdfTemplateId,
  type VoucherStudioDTO,
  type VoucherType,
  type VoucherWebThemePreset,
} from "@/types/travel-vouchers";
import { cn } from "@/lib/utils";

export interface VoucherSidebarEditorProps {
  voucher: VoucherStudioDTO;
  availableTrips?: Array<{
    id: string;
    trip_number?: string | null;
    title: string;
    destination_city?: string | null;
    client_name?: string | null;
  }>;
  onChange: (next: VoucherStudioDTO) => void;
  onTripCreated?: (trip: {
    id: string;
    trip_number?: string | null;
    title: string;
    destination_city?: string | null;
    client_name?: string | null;
  }, publicToken: string | null) => void;
  activeTabOverride?: string;
  onTabChange?: (tab: string) => void;
}

const PDF_TEMPLATES: Array<{ id: VoucherPdfTemplateId; label: string; desc: string }> = [
  { id: "a4-boarding", label: "Guia A4 Clássico", desc: "Voucher estruturado para impressão e PDF" },
  { id: "editorial-clean", label: "Editorial Boutique", desc: "Capa panorâmica e blocos limpos" },
  { id: "executive-dark", label: "Executivo Noturno", desc: "Alto contraste escuro com acento" },
  { id: "story-916", label: "Story 9:16 (WhatsApp)", desc: "Formato vertical rápido para celular" },
];

const WEB_THEMES: Array<{ id: VoucherWebThemePreset; label: string }> = [
  { id: "editorial", label: "Editorial" },
  { id: "modern", label: "Moderno" },
  { id: "boutique", label: "Boutique" },
  { id: "dark", label: "Noturno" },
];

const HERO_LAYOUTS: Array<{ id: VoucherHeroLayout; label: string }> = [
  { id: "split", label: "Dividido" },
  { id: "immersive", label: "Banner Imersivo" },
  { id: "gallery_mosaic_3", label: "Mosaico 3 Fotos" },
  { id: "minimal", label: "Minimalista" },
];

export function VoucherSidebarEditor({
  voucher,
  availableTrips = [],
  onChange,
  onTripCreated,
  activeTabOverride,
  onTabChange,
}: VoucherSidebarEditorProps) {
  const [internalTab, setInternalTab] = useState("geral");
  const [showQuickTripForm, setShowQuickTripForm] = useState(false);
  const [quickClientName, setQuickClientName] = useState(voucher.passengers?.[0]?.name || "");
  const [quickClientEmail, setQuickClientEmail] = useState("");
  const [quickClientPhone, setQuickClientPhone] = useState("");
  const [quickClientDoc, setQuickClientDoc] = useState(voucher.passengers?.[0]?.document || "");
  const [isLinkingTrip, setIsLinkingTrip] = useState(false);
  const activeTab = activeTabOverride || internalTab;

  const handleCreateQuickTrip = async () => {
    if (!quickClientName.trim()) {
      toast.error("Informe o nome do viajante titular.");
      return;
    }
    try {
      setIsLinkingTrip(true);
      const res = await createAndLinkTripForVoucher({
        data: {
          voucherId: voucher.id,
          destination: voucher.destination || "Viagem",
          clientName: quickClientName.trim(),
          clientEmail: quickClientEmail.trim() || null,
          clientPhone: quickClientPhone.trim() || null,
          clientDocument: quickClientDoc.trim() || null,
        },
      });
      onTripCreated?.(res.trip, res.public_token);
      setShowQuickTripForm(false);
      toast.success("Viagem criada e vinculada! Link público gerado.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao vincular viagem.");
    } finally {
      setIsLinkingTrip(false);
    }
  };

  const handleTabSelect = (val: string) => {
    setInternalTab(val);
    onTabChange?.(val);
  };

  const updateStudioConfig = (patch: Partial<VoucherStudioDTO["studio_config"]>) => {
    onChange({
      ...voucher,
      studio_config: {
        ...voucher.studio_config,
        ...patch,
      },
    });
  };

  const galleryItems: ProposalMediaItem[] = (voucher.studio_config?.media_gallery || []).map((m, idx) => ({
    id: (m as { id?: string }).id || `voucher-media-${idx}`,
    url: m.url,
    caption: m.caption,
    type: m.type === "video" ? "video" : "image",
  }));

  return (
    <div className="flex flex-col h-full bg-card text-card-foreground overflow-hidden">
      <div className="px-4 py-3 border-b border-border/80 flex items-center justify-between shrink-0">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Editor do Voucher
        </span>
        <span className="text-xs font-mono font-semibold text-primary">{voucher.voucher_code}</span>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabSelect} className="flex-1 flex flex-col min-h-0">
        <div className="px-3 pt-2 pb-1 border-b border-border/60 shrink-0 waesy-tab-strip">
          <TabsList className="inline-flex h-auto gap-1 bg-muted/50 p-1 rounded-lg w-max">
            <TabsTrigger value="geral" className="text-xs px-3 py-2 gap-2">
              <Compass className="size-3.5" /> Geral
            </TabsTrigger>
            <TabsTrigger value="pax" className="text-xs px-3 py-2 gap-2">
              <Users className="size-3.5" /> Viajantes
            </TabsTrigger>
            <TabsTrigger value="voos" className="text-xs px-3 py-2 gap-2">
              <Plane className="size-3.5" /> Voos
            </TabsTrigger>
            <TabsTrigger value="hoteis" className="text-xs px-3 py-2 gap-2">
              <Building2 className="size-3.5" /> Hotéis
            </TabsTrigger>
            <TabsTrigger value="servicos" className="text-xs px-3 py-2 gap-2">
              <Car className="size-3.5" /> Transfers
            </TabsTrigger>
            <TabsTrigger value="roteiro" className="text-xs px-3 py-2 gap-2">
              <Calendar className="size-3.5" /> Roteiro
            </TabsTrigger>
            <TabsTrigger value="apoio" className="text-xs px-3 py-2 gap-2">
              <ShieldCheck className="size-3.5" /> Apoio
            </TabsTrigger>
            <TabsTrigger value="design" className="text-xs px-3 py-2 gap-2">
              <Palette className="size-3.5" /> Design
            </TabsTrigger>
          </TabsList>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-waesy">
          {/* ── 1. GERAL & MÍDIAS ── */}
          <TabsContent value="geral" className="mt-0 space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Destino / Título do Voucher</Label>
              <Input
                value={voucher.destination}
                onChange={(e) => onChange({ ...voucher, destination: e.target.value })}
                placeholder="Ex: Porto de Galinhas · Pousada Jardins"
                className="h-11 min-h-11"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Subtítulo ou Período</Label>
              <Input
                value={voucher.studio_config?.subtitle || ""}
                onChange={(e) => updateStudioConfig({ subtitle: e.target.value })}
                placeholder="Ex: 17/02/2027 a 24/02/2027 · 7 noites"
                className="h-11 min-h-11"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Localizador Geral / Reserva Principal</Label>
              <Input
                value={voucher.studio_config?.general_locator || ""}
                onChange={(e) => updateStudioConfig({ general_locator: e.target.value })}
                placeholder="Ex: MCFBRFQ"
                className="h-11 min-h-11 font-mono uppercase"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Tipo de Voucher</Label>
              <Select
                value={voucher.voucher_type || "package"}
                onValueChange={(val) => onChange({ ...voucher, voucher_type: val })}
              >
                <SelectTrigger className="h-11 min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(VOUCHER_TYPE_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Vincular à Viagem (Minhas Viagens)</Label>
              <Select
                value={voucher.trip_id || "__none__"}
                onValueChange={(val) =>
                  onChange({ ...voucher, trip_id: val === "__none__" ? null : val })
                }
              >
                <SelectTrigger className="h-11 min-h-11">
                  <SelectValue placeholder="Selecione uma viagem" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sem vínculo de viagem</SelectItem>
                  {availableTrips.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {[t.trip_number, t.client_name || t.title, t.destination_city]
                        .filter(Boolean)
                        .join(" · ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Ao vincular uma viagem, o voucher aparece automaticamente em Minhas Viagens no perfil do cliente.
              </p>
              {!voucher.trip_id && (
                <div className="pt-1">
                  {!showQuickTripForm ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowQuickTripForm(true)}
                      className="w-full h-11 min-h-11 sm:h-10 sm:min-h-10 text-xs font-bold gap-2"
                    >
                      <Plus className="size-3.5" />
                      <span>Criar Viagem e Gerar Link Único</span>
                    </Button>
                  ) : (
                    <div className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                      <span className="text-xs font-bold block">Vincular ao Cliente (Minhas Viagens)</span>
                      <Input
                        value={quickClientName}
                        onChange={(e) => setQuickClientName(e.target.value)}
                        placeholder="Nome completo do cliente *"
                        className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                      />
                      <Input
                        value={quickClientEmail}
                        onChange={(e) => setQuickClientEmail(e.target.value)}
                        placeholder="E-mail do cliente (para login)"
                        className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          value={quickClientPhone}
                          onChange={(e) => setQuickClientPhone(e.target.value)}
                          placeholder="WhatsApp"
                          className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                        />
                        <Input
                          value={quickClientDoc}
                          onChange={(e) => setQuickClientDoc(e.target.value)}
                          placeholder="CPF"
                          className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setShowQuickTripForm(false)}
                          className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isLinkingTrip}
                          onClick={() => void handleCreateQuickTrip()}
                          className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-9 text-xs font-bold"
                        >
                          {isLinkingTrip ? "Vinculando..." : "Confirmar"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Foto de Capa do Destino</Label>
              <ImageUpload
                value={voucher.cover_image_url || ""}
                onChange={(url) => onChange({ ...voucher, cover_image_url: url })}
                onRemove={() => onChange({ ...voucher, cover_image_url: null })}
                bucket="destination-media"
                aspectPreset="widescreen"
                showExternalUrlOption
              />
            </div>

            <MediaGalleryField
              label="Galeria de Fotos & Vídeos da Viagem"
              items={galleryItems}
              onChange={(next) =>
                updateStudioConfig({
                  media_gallery: next.map((m) => ({
                    url: m.url,
                    caption: m.caption,
                    type: m.type === "video" ? "video" : "image",
                  })),
                })
              }
              bucket="destination-media"
              allowVideos
              maxItems={12}
            />
          </TabsContent>

          {/* ── 2. VIAJANTES ── */}
          <TabsContent value="pax" className="mt-0 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Passageiros ({voucher.passengers.length})
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...voucher,
                    passengers: [...voucher.passengers, { name: "", document: "", seat: "" }],
                  })
                }
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
              >
                <Plus className="size-3.5" /> Adicionar
              </Button>
            </div>

            {voucher.passengers.map((p, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-muted-foreground">Viajante #{idx + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    aria-label="Remover viajante"
                    onClick={() =>
                      onChange({
                        ...voucher,
                        passengers: voucher.passengers.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
                <Input
                  value={p.name || ""}
                  onChange={(e) => {
                    const next = [...voucher.passengers];
                    next[idx] = { ...next[idx], name: e.target.value };
                    onChange({ ...voucher, passengers: next });
                  }}
                  placeholder="Nome completo"
                  className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={p.document || ""}
                    onChange={(e) => {
                      const next = [...voucher.passengers];
                      next[idx] = { ...next[idx], document: e.target.value };
                      onChange({ ...voucher, passengers: next });
                    }}
                    placeholder="CPF / Passaporte"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={p.seat || ""}
                    onChange={(e) => {
                      const next = [...voucher.passengers];
                      next[idx] = { ...next[idx], seat: e.target.value };
                      onChange({ ...voucher, passengers: next });
                    }}
                    placeholder="Assento (opcional)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
              </div>
            ))}
          </TabsContent>

          {/* ── 3. VOOS ── */}
          <TabsContent value="voos" className="mt-0 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Trechos Aéreos ({voucher.flights.length})
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...voucher,
                    flights: [
                      ...voucher.flights,
                      {
                        airline: "",
                        flight_number: "",
                        origin: "",
                        destination: "",
                        date: "",
                        departure_time: "",
                        arrival_time: "",
                        locator: "",
                        baggage: "1x 10kg mão",
                        class: "Econômica",
                      },
                    ],
                  })
                }
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
              >
                <Plus className="size-3.5" /> Adicionar Voo
              </Button>
            </div>

            {voucher.flights.map((f, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Voo #{idx + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    aria-label="Remover voo"
                    onClick={() =>
                      onChange({ ...voucher, flights: voucher.flights.filter((_, i) => i !== idx) })
                    }
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={f.airline || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], airline: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Cia Aérea (ex: Azul)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.flight_number || f.flightNumber || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], flight_number: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Nº Voo (ex: 4498)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={f.origin || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], origin: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Origem (ex: XAP)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.destination || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], destination: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Destino (ex: REC)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Input
                    type="date"
                    value={(f.date || f.departureDate || "").slice(0, 10)}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], date: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.departure_time || f.departureTime || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], departure_time: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Saída 05:30"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.arrival_time || f.arrivalTime || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], arrival_time: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Chegada 06:55"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={f.locator || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], locator: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Localizador (PNR)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.baggage || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], baggage: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Bagagem"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Input
                    value={f.class || f.cabinClass || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], class: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Classe"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.seat || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], seat: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Assento"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.terminal || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], terminal: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Term."
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={f.gate || ""}
                    onChange={(e) => {
                      const next = [...voucher.flights];
                      next[idx] = { ...next[idx], gate: e.target.value };
                      onChange({ ...voucher, flights: next });
                    }}
                    placeholder="Portão"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
              </div>
            ))}
          </TabsContent>

          {/* ── 4. HOSPEDAGENS ── */}
          <TabsContent value="hoteis" className="mt-0 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Hospedagens ({voucher.hotels.length})
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...voucher,
                    hotels: [
                      ...voucher.hotels,
                      { name: "", city: "", checkin: "", checkout: "", room_type: "Standard", meal_plan: "Café da Manhã", confirmation: "" },
                    ],
                  })
                }
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
              >
                <Plus className="size-3.5" /> Adicionar Hotel
              </Button>
            </div>

            {voucher.hotels.map((h, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Hotel #{idx + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    aria-label="Remover hotel"
                    onClick={() =>
                      onChange({ ...voucher, hotels: voucher.hotels.filter((_, i) => i !== idx) })
                    }
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
                <Input
                  value={h.name || h.hotelName || ""}
                  onChange={(e) => {
                    const next = [...voucher.hotels];
                    next[idx] = { ...next[idx], name: e.target.value };
                    onChange({ ...voucher, hotels: next });
                  }}
                  placeholder="Nome do Hotel / Pousada"
                  className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={h.city || ""}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], city: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    placeholder="Cidade"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={h.confirmation || h.confirmationCode || ""}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], confirmation: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    placeholder="Código Reserva"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    type="date"
                    value={(h.checkin || h.checkInDate || "").slice(0, 10)}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], checkin: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    type="date"
                    value={(h.checkout || h.checkOutDate || "").slice(0, 10)}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], checkout: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={h.room_type || h.roomType || ""}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], room_type: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    placeholder="Acomodação"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={h.meal_plan || h.boardBasis || ""}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], meal_plan: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    placeholder="Regime (ex: Café da Manhã)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={h.address || ""}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], address: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    placeholder="Endereço do Hotel"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={h.phone || ""}
                    onChange={(e) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], phone: e.target.value };
                      onChange({ ...voucher, hotels: next });
                    }}
                    placeholder="Telefone / Recepção"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Foto do Hotel (opcional)</Label>
                  <ImageUpload
                    value={h.photo_url || ""}
                    onChange={(url) => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], photo_url: url };
                      onChange({ ...voucher, hotels: next });
                    }}
                    onRemove={() => {
                      const next = [...voucher.hotels];
                      next[idx] = { ...next[idx], photo_url: null };
                      onChange({ ...voucher, hotels: next });
                    }}
                    bucket="destination-media"
                    aspectPreset="classified"
                    showExternalUrlOption
                  />
                </div>
              </div>
            ))}
          </TabsContent>

          {/* ── 5. TRANSFERS & PASSEIOS ── */}
          <TabsContent value="servicos" className="mt-0 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Transfers ({voucher.transfers.length})
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onChange({
                      ...voucher,
                      transfers: [
                        ...voucher.transfers,
                        { type: "Transfer Privativo", origin: "Aeroporto", destination: "Hotel", date: "", pickup_time: "" },
                      ],
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
                >
                  <Plus className="size-3.5" /> Transfer
                </Button>
              </div>
              {voucher.transfers.map((t, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">Transfer #{idx + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      onClick={() =>
                        onChange({ ...voucher, transfers: voucher.transfers.filter((_, i) => i !== idx) })
                      }
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                  <Input
                    value={t.type || t.name || ""}
                    onChange={(e) => {
                      const next = [...voucher.transfers];
                      next[idx] = { ...next[idx], type: e.target.value };
                      onChange({ ...voucher, transfers: next });
                    }}
                    placeholder="Tipo (ex: Van Executiva)"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={t.origin || t.pickupLocation || ""}
                      onChange={(e) => {
                        const next = [...voucher.transfers];
                        next[idx] = { ...next[idx], origin: e.target.value };
                        onChange({ ...voucher, transfers: next });
                      }}
                      placeholder="Origem"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={t.destination || t.dropoffLocation || ""}
                      onChange={(e) => {
                        const next = [...voucher.transfers];
                        next[idx] = { ...next[idx], destination: e.target.value };
                        onChange({ ...voucher, transfers: next });
                      }}
                      placeholder="Destino"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      value={(t.date || "").slice(0, 10)}
                      onChange={(e) => {
                        const next = [...voucher.transfers];
                        next[idx] = { ...next[idx], date: e.target.value };
                        onChange({ ...voucher, transfers: next });
                      }}
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={t.pickup_time || t.pickupTime || ""}
                      onChange={(e) => {
                        const next = [...voucher.transfers];
                        next[idx] = { ...next[idx], pickup_time: e.target.value };
                        onChange({ ...voucher, transfers: next });
                      }}
                      placeholder="Horário coleta"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={t.driverName || ""}
                      onChange={(e) => {
                        const next = [...voucher.transfers];
                        next[idx] = { ...next[idx], driverName: e.target.value };
                        onChange({ ...voucher, transfers: next });
                      }}
                      placeholder="Motorista / Receptivo"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={t.driverPhone || t.driverContact || ""}
                      onChange={(e) => {
                        const next = [...voucher.transfers];
                        next[idx] = { ...next[idx], driverPhone: e.target.value };
                        onChange({ ...voucher, transfers: next });
                      }}
                      placeholder="Telefone Motorista"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-3 pt-2 border-t border-border/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Passeios & Ingressos ({voucher.tours.length})
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onChange({
                      ...voucher,
                      tours: [...voucher.tours, { title: "", date: "", duration: "", location: "" }],
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
                >
                  <Plus className="size-3.5" /> Passeio
                </Button>
              </div>
              {voucher.tours.map((tour, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">Passeio #{idx + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      onClick={() =>
                        onChange({ ...voucher, tours: voucher.tours.filter((_, i) => i !== idx) })
                      }
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                  <Input
                    value={tour.title || ""}
                    onChange={(e) => {
                      const next = [...voucher.tours];
                      next[idx] = { ...next[idx], title: e.target.value };
                      onChange({ ...voucher, tours: next });
                    }}
                    placeholder="Nome do passeio ou ingresso"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="date"
                      value={(tour.date || "").slice(0, 10)}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], date: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={tour.start_time || tour.pickup_time || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], start_time: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Horário (ex: 08:30)"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={tour.meeting_point || tour.location || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], meeting_point: e.target.value, location: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Ponto de encontro"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={tour.contact_phone || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], contact_phone: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Contato / WhatsApp"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10 font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={tour.end_time || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], end_time: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Término (ex: 17:00)"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={tour.duration || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], duration: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Duração (ex: 6h)"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={tour.address || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], address: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Endereço / Local"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={tour.city || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], city: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Cidade"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={tour.supplier || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], supplier: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Fornecedor / Operadora"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={tour.confirmation_code || ""}
                      onChange={(e) => {
                        const next = [...voucher.tours];
                        next[idx] = { ...next[idx], confirmation_code: e.target.value };
                        onChange({ ...voucher, tours: next });
                      }}
                      placeholder="Localizador / Ingresso"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10 font-mono"
                    />
                  </div>
                  <Textarea
                    rows={2}
                    value={tour.full_itinerary || tour.description || ""}
                    onChange={(e) => {
                      const next = [...voucher.tours];
                      next[idx] = { ...next[idx], full_itinerary: e.target.value, description: e.target.value };
                      onChange({ ...voucher, tours: next });
                    }}
                    placeholder="Roteiro completo e orientações..."
                    className="text-xs"
                  />
                  <ImageUpload
                    value={tour.photo_url || ""}
                    onChange={(url) => {
                      const next = [...voucher.tours];
                      next[idx] = { ...next[idx], photo_url: url };
                      onChange({ ...voucher, tours: next });
                    }}
                    onRemove={() => {
                      const next = [...voucher.tours];
                      next[idx] = { ...next[idx], photo_url: null };
                      onChange({ ...voucher, tours: next });
                    }}
                    bucket="destination-media"
                    aspectPreset="classified"
                    showExternalUrlOption
                  />
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-border/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                    Números Locais do Destino ({(voucher.studio_config?.local_emergency_contacts || []).length})
                  </span>
                  <span className="text-2xs text-muted-foreground">
                    190, 192, 193, 191 e 199 já aparecem automaticamente.
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStudioConfig({
                      local_emergency_contacts: [
                        ...(voucher.studio_config?.local_emergency_contacts || []),
                        { name: "", phone: "", category: "Apoio Local", whatsapp: false, is24h: true },
                      ],
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
                >
                  <Plus className="size-3.5" /> Local
                </Button>
              </div>
              {(voucher.studio_config?.local_emergency_contacts || []).map((lc, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">Local #{idx + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      onClick={() =>
                        updateStudioConfig({
                          local_emergency_contacts: (voucher.studio_config?.local_emergency_contacts || []).filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={lc.name || ""}
                      onChange={(e) => {
                        const next = [...(voucher.studio_config?.local_emergency_contacts || [])];
                        next[idx] = { ...next[idx], name: e.target.value };
                        updateStudioConfig({ local_emergency_contacts: next });
                      }}
                      placeholder="Ex: Delegacia do Turista / Hospital"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={lc.phone || ""}
                      onChange={(e) => {
                        const next = [...(voucher.studio_config?.local_emergency_contacts || [])];
                        next[idx] = { ...next[idx], phone: e.target.value };
                        updateStudioConfig({ local_emergency_contacts: next });
                      }}
                      placeholder="Telefone local"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* ── 6. ROTEIRO DIA A DIA ── */}
          <TabsContent value="roteiro" className="mt-0 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Roteiro ({voucher.itinerary.length} dias)
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange({
                    ...voucher,
                    itinerary: [
                      ...voucher.itinerary,
                      {
                        day_number: voucher.itinerary.length + 1,
                        title: `Dia ${voucher.itinerary.length + 1}`,
                        city: "",
                        description: "",
                      },
                    ],
                  })
                }
                className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
              >
                <Plus className="size-3.5" /> Adicionar Dia
              </Button>
            </div>
            {voucher.itinerary.map((day, idx) => (
              <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-primary">Dia {day.day_number || idx + 1}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() =>
                      onChange({
                        ...voucher,
                        itinerary: voucher.itinerary.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={day.title || ""}
                    onChange={(e) => {
                      const next = [...voucher.itinerary];
                      next[idx] = { ...next[idx], title: e.target.value };
                      onChange({ ...voucher, itinerary: next });
                    }}
                    placeholder="Título do dia"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Input
                    value={day.city || ""}
                    onChange={(e) => {
                      const next = [...voucher.itinerary];
                      next[idx] = { ...next[idx], city: e.target.value };
                      onChange({ ...voucher, itinerary: next });
                    }}
                    placeholder="Cidade"
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                </div>
                <Textarea
                  value={day.description || ""}
                  onChange={(e) => {
                    const next = [...voucher.itinerary];
                    next[idx] = { ...next[idx], description: e.target.value };
                    onChange({ ...voucher, itinerary: next });
                  }}
                  placeholder="Programação do dia..."
                  rows={3}
                />
              </div>
            ))}

            <div className="pt-3 border-t border-border/60 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  O que fazer no destino ({(voucher.studio_config?.destination_tips || []).length})
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStudioConfig({
                      destination_tips: [...(voucher.studio_config?.destination_tips || []), ""],
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
                >
                  <Plus className="size-3.5" /> Dica
                </Button>
              </div>
              {(voucher.studio_config?.destination_tips || []).map((tip, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={tip}
                    onChange={(e) => {
                      const next = [...(voucher.studio_config?.destination_tips || [])];
                      next[idx] = e.target.value;
                      updateStudioConfig({ destination_tips: next });
                    }}
                    placeholder="Ex: Passeio de barco ao pôr do sol, restaurante local..."
                    className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() =>
                      updateStudioConfig({
                        destination_tips: (voucher.studio_config?.destination_tips || []).filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* ── 7. APOIO, SEGURO & REGRAS ── */}
          <TabsContent value="apoio" className="mt-0 space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Orientações para o Viajante (Visível no Link Público)</Label>
              <Textarea
                value={voucher.studio_config?.traveler_notes || ""}
                onChange={(e) => updateStudioConfig({ traveler_notes: e.target.value })}
                placeholder="Ex: Check-in antecipado confirmado. Levar documento original com foto..."
                rows={4}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Regras & Cartões de Orientação ({(voucher.studio_config?.rules || []).length})
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStudioConfig({
                      rules: [
                        ...(voucher.studio_config?.rules || []),
                        { title: "", description: "", badge: "Orientação" },
                      ],
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
                >
                  <Plus className="size-3.5" /> Regra
                </Button>
              </div>
              {(voucher.studio_config?.rules || []).map((rule, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      value={rule.title}
                      onChange={(e) => {
                        const next = [...(voucher.studio_config?.rules || [])];
                        next[idx] = { ...next[idx], title: e.target.value };
                        updateStudioConfig({ rules: next });
                      }}
                      placeholder="Título da regra"
                      className="h-11 min-h-11 sm:h-9 sm:min-h-9 flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      onClick={() =>
                        updateStudioConfig({
                          rules: (voucher.studio_config?.rules || []).filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                  <Textarea
                    value={rule.description}
                    onChange={(e) => {
                      const next = [...(voucher.studio_config?.rules || [])];
                      next[idx] = { ...next[idx], description: e.target.value };
                      updateStudioConfig({ rules: next });
                    }}
                    placeholder="Descrição da orientação..."
                    rows={2}
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2 p-3 rounded-xl border border-border/80 bg-muted/20">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                Seguro Viagem
              </span>
              <Input
                value={voucher.insurance?.provider || ""}
                onChange={(e) =>
                  onChange({ ...voucher, insurance: { ...voucher.insurance, provider: e.target.value } })
                }
                placeholder="Seguradora (ex: Assist Card)"
                className="h-11 min-h-11 sm:h-10 sm:min-h-10"
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={voucher.insurance?.policy_number || ""}
                  onChange={(e) =>
                    onChange({ ...voucher, insurance: { ...voucher.insurance, policy_number: e.target.value } })
                  }
                  placeholder="Nº Apólice"
                  className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                />
                <Input
                  value={voucher.insurance?.emergency_phone || ""}
                  onChange={(e) =>
                    onChange({ ...voucher, insurance: { ...voucher.insurance, emergency_phone: e.target.value } })
                  }
                  placeholder="Telefone 24h"
                  className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Contatos de Emergência ({voucher.emergency_contacts.length})
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onChange({
                      ...voucher,
                      emergency_contacts: [
                        ...voucher.emergency_contacts,
                        { name: "", phone: "", category: "Plantão Local", whatsapp: true, is24h: true },
                      ],
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
                >
                  <Plus className="size-3.5" /> Contato
                </Button>
              </div>
              {voucher.emergency_contacts.map((c, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">Contato #{idx + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      onClick={() =>
                        onChange({
                          ...voucher,
                          emergency_contacts: voucher.emergency_contacts.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={c.name || ""}
                      onChange={(e) => {
                        const next = [...voucher.emergency_contacts];
                        next[idx] = { ...next[idx], name: e.target.value };
                        onChange({ ...voucher, emergency_contacts: next });
                      }}
                      placeholder="Nome / Receptivo"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={c.phone || ""}
                      onChange={(e) => {
                        const next = [...voucher.emergency_contacts];
                        next[idx] = { ...next[idx], phone: e.target.value };
                        onChange({ ...voucher, emergency_contacts: next });
                      }}
                      placeholder="Telefone / WhatsApp"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-border/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                    Números Locais do Destino ({(voucher.studio_config?.local_emergency_contacts || []).length})
                  </span>
                  <span className="text-2xs text-muted-foreground">
                    190, 192, 193, 191 e 199 já aparecem automaticamente.
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStudioConfig({
                      local_emergency_contacts: [
                        ...(voucher.studio_config?.local_emergency_contacts || []),
                        { name: "", phone: "", category: "Apoio Local", whatsapp: false, is24h: true },
                      ],
                    })
                  }
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 gap-2 text-xs"
                >
                  <Plus className="size-3.5" /> Local
                </Button>
              </div>
              {(voucher.studio_config?.local_emergency_contacts || []).map((lc, idx) => (
                <div key={idx} className="p-3 rounded-xl border border-border/80 bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">Local #{idx + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      onClick={() =>
                        updateStudioConfig({
                          local_emergency_contacts: (voucher.studio_config?.local_emergency_contacts || []).filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={lc.name || ""}
                      onChange={(e) => {
                        const next = [...(voucher.studio_config?.local_emergency_contacts || [])];
                        next[idx] = { ...next[idx], name: e.target.value };
                        updateStudioConfig({ local_emergency_contacts: next });
                      }}
                      placeholder="Ex: Delegacia do Turista / Hospital"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                    <Input
                      value={lc.phone || ""}
                      onChange={(e) => {
                        const next = [...(voucher.studio_config?.local_emergency_contacts || [])];
                        next[idx] = { ...next[idx], phone: e.target.value };
                        updateStudioConfig({ local_emergency_contacts: next });
                      }}
                      placeholder="Telefone local"
                      className="h-11 min-h-11 sm:h-10 sm:min-h-10"
                    />
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* ── 8. DESIGN, TEMPLATES & WEB ── */}
          <TabsContent value="design" className="mt-0 space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Template do Documento (PDF / Story)
              </Label>
              <div className="grid grid-cols-1 gap-2">
                {PDF_TEMPLATES.map((tpl) => {
                  const active = voucher.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        onChange({
                          ...voucher,
                          template: tpl.id,
                          studio_config: {
                            ...voucher.studio_config,
                            canvas_format: tpl.id === "story-916" ? "story-916" : "a4-portrait",
                          },
                        })
                      }
                      className={cn(
                        "p-3 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary/10"
                          : "border-border/80 bg-muted/20 hover:bg-muted/40",
                      )}
                    >
                      <div className="text-xs font-bold text-foreground">{tpl.label}</div>
                      <div className="text-xs text-muted-foreground">{tpl.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/60">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Tema da Página Web
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {WEB_THEMES.map((t) => {
                  const active = (voucher.studio_config?.theme_preset || "editorial") === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => updateStudioConfig({ theme_preset: t.id })}
                      className={cn(
                        "h-11 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/80 bg-muted/20 text-foreground hover:bg-muted/40",
                      )}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Layout da Capa Web
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {HERO_LAYOUTS.map((hl) => {
                  const active = (voucher.studio_config?.hero_layout || "split") === hl.id;
                  return (
                    <button
                      key={hl.id}
                      type="button"
                      onClick={() => updateStudioConfig({ hero_layout: hl.id })}
                      className={cn(
                        "h-11 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/80 bg-muted/20 text-foreground hover:bg-muted/40",
                      )}
                    >
                      {hl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Cor de Destaque
              </Label>
              <div className="flex flex-wrap gap-2">
                {BRAND_COLOR_PRESETS.map((preset) => {
                  const active = voucher.studio_config?.brand_color === preset.value;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => updateStudioConfig({ brand_color: preset.value })}
                      title={preset.label}
                      aria-label={preset.label}
                      className={cn(
                        "size-11 min-h-11 min-w-11 rounded-full border-2 cursor-pointer transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "border-foreground scale-110" : "border-transparent",
                      )}
                      style={{ backgroundColor: preset.value }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Formato da Lâmina PDF
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {([
                  { id: "a4-portrait", label: "A4 Retrato" },
                  { id: "a4-landscape", label: "A4 Paisagem" },
                  { id: "story-916", label: "Story 9:16" },
                ] as const).map((fmt) => {
                  const active = (voucher.studio_config?.canvas_format || "a4-portrait") === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() =>
                        onChange({
                          ...voucher,
                          template: fmt.id === "story-916" ? "story-916" : voucher.template === "story-916" ? "a4-boarding" : voucher.template,
                          studio_config: { ...voucher.studio_config, canvas_format: fmt.id },
                        })
                      }
                      className={cn(
                        "h-11 min-h-11 sm:h-10 sm:min-h-10 px-2 rounded-xl border text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "border-primary bg-primary/10 text-primary" : "border-border/80 bg-muted/20",
                      )}
                    >
                      {fmt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Tipografia
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {FONT_PRESET_OPTIONS.map((f) => {
                  const active = (voucher.studio_config?.font_preset || FONT_PRESET_OPTIONS[0].id) === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => updateStudioConfig({ font_preset: f.id })}
                      className={cn(
                        "h-11 min-h-11 sm:h-10 sm:min-h-10 px-3 rounded-xl border text-xs font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "border-primary bg-primary/10 text-primary" : "border-border/80 bg-muted/20",
                      )}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Fundo do Documento
              </Label>
              <div className="flex flex-wrap gap-2">
                {CANVAS_BG_PRESETS.map((bg) => {
                  const active = voucher.studio_config?.canvas_bg_color === bg.value;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => updateStudioConfig({ canvas_bg_color: bg.value })}
                      title={bg.label}
                      aria-label={bg.label}
                      className={cn(
                        "size-11 min-h-11 min-w-11 rounded-full border-2 cursor-pointer transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "border-primary scale-110" : "border-border",
                      )}
                      style={{ backgroundColor: bg.value }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/60">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Seções Visíveis na Página Web
              </Label>
              {[
                { key: "flight_route_map", label: "Mapa de Rota Aérea" },
                { key: "gallery", label: "Galeria de Fotos & Vídeos" },
                { key: "itinerary", label: "Roteiro Dia a Dia" },
                { key: "rules", label: "Orientações & Regras" },
                { key: "emergency", label: "Contatos de Emergência" },
              ].map((sec) => {
                const hidden = (voucher.studio_config?.hidden_sections || []).includes(sec.key);
                return (
                  <div
                    key={sec.key}
                    className="flex items-center justify-between px-3 py-2 rounded-xl border border-border/70 bg-muted/20"
                  >
                    <span className="text-xs font-semibold">{sec.label}</span>
                    <Switch
                      checked={!hidden}
                      onCheckedChange={(visible) => {
                        const current = voucher.studio_config?.hidden_sections || [];
                        const next = visible
                          ? current.filter((k) => k !== sec.key)
                          : Array.from(new Set([...current, sec.key]));
                        updateStudioConfig({ hidden_sections: next });
                      }}
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl border border-border/80 bg-muted/20">
              <div>
                <p className="text-xs font-bold">QR Code da Versão Digital (PDF)</p>
                <p className="text-xs text-muted-foreground">Abre o voucher no celular ao escanear o PDF impresso</p>
              </div>
              <Switch
                checked={voucher.studio_config?.show_qr_code !== false}
                onCheckedChange={(checked) => updateStudioConfig({ show_qr_code: checked })}
              />
            </div>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
