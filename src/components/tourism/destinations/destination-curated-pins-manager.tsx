import React, { useEffect, useState } from "react";
import {
  Compass,
  Edit2,
  Loader2,
  MapPin,
  Plus,
  Store,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ui/image-upload";
import { MediaGalleryField } from "@/components/ui/media-gallery-field";
import { MapLibreCanvas } from "@/components/mobility/maplibre-canvas";
import type { ProposalMediaItem } from "@/lib/tourism/proposal-normalization";
import {
  deleteDestinationCuratedPinFn,
  listDestinationCuratedPinsFn,
  listPlatformPartnerStoresByCityFn,
  upsertDestinationCuratedPinFn,
  type DestinationCuratedPinDTO,
  type DestinationPinType,
  type PlatformPartnerStoreDTO,
} from "@/services/destination-pins.functions";

interface DestinationCuratedPinsManagerProps {
  city: string;
  state?: string;
  country?: string;
  destinationSlug?: string | null;
  storeId?: string | null;
}

const PIN_TYPE_OPTIONS: Array<{ value: DestinationPinType; label: string }> = [
  { value: "attraction", label: "Ponto Turístico" },
  { value: "beach", label: "Praia" },
  { value: "restaurant", label: "Restaurante / Bar Parceiro" },
  { value: "store", label: "Loja Parceira" },
  { value: "hotel", label: "Hospedagem" },
  { value: "boarding", label: "Ponto de Embarque" },
  { value: "port", label: "Porto (Cruzeiro)" },
  { value: "airport", label: "Aeroporto" },
];

export function DestinationCuratedPinsManager({
  city,
  state = "",
  country = "Brasil",
  destinationSlug = null,
  storeId = null,
}: DestinationCuratedPinsManagerProps) {
  const [pins, setPins] = useState<DestinationCuratedPinDTO[]>([]);
  const [partnerStores, setPartnerStores] = useState<PlatformPartnerStoreDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);

  // Formulário nativo com Uploaders de Bucket Supabase + Mapa Clicável
  const [pinType, setPinType] = useState<DestinationPinType>("attraction");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [latNum, setLatNum] = useState(-26.9926);
  const [lngNum, setLngNum] = useState(-48.6345);
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [galleryMedia, setGalleryMedia] = useState<ProposalMediaItem[]>([]);
  const [priceLabel, setPriceLabel] = useState("");
  const [suggestedDay, setSuggestedDay] = useState("");
  const [suggestedTime, setSuggestedTime] = useState("");
  const [isIncluded, setIsIncluded] = useState(false);
  const [partnerStoreId, setPartnerStoreId] = useState("");
  const [partnerMenuUrl, setPartnerMenuUrl] = useState("");
  const [discountLabel, setDiscountLabel] = useState("");
  const [couponCode, setCouponCode] = useState("");

  const resetForm = () => {
    setEditingPinId(null);
    setPinType("attraction");
    setTitle("");
    setDescription("");
    setAddress("");
    setCoverImageUrl("");
    setGalleryMedia([]);
    setPriceLabel("");
    setSuggestedDay("");
    setSuggestedTime("");
    setIsIncluded(false);
    setPartnerStoreId("");
    setPartnerMenuUrl("");
    setDiscountLabel("");
    setCouponCode("");
  };

  const handleEditPin = (pin: DestinationCuratedPinDTO) => {
    setEditingPinId(pin.id);
    setPinType(pin.pin_type);
    setTitle(pin.title);
    setDescription(pin.description || "");
    setAddress(pin.address || "");
    setLatNum(pin.latitude);
    setLngNum(pin.longitude);
    setCoverImageUrl(pin.cover_image_url || "");
    setGalleryMedia(
      Array.isArray(pin.media)
        ? pin.media.map((m, idx) => ({
            id: (m as any).id || `pin-media-${idx}-${Date.now()}`,
            type: m.type === "video" ? "video" : "image",
            url: m.url,
            caption: m.caption,
          }))
        : [],
    );
    setPriceLabel(pin.price_label || "");
    setSuggestedDay(pin.suggested_day ? String(pin.suggested_day) : "");
    setSuggestedTime(pin.suggested_time || "");
    setIsIncluded(Boolean(pin.is_included_in_tour));
    setPartnerStoreId(pin.partner_store_id || "");
    setPartnerMenuUrl(pin.partner_menu_url || "");
    setDiscountLabel(pin.exclusive_discount_label || "");
    setCouponCode(pin.exclusive_coupon_code || "");
  };

  const loadPins = async () => {
    if (!city.trim() && !destinationSlug) return;
    try {
      setLoading(true);
      setErrorMsg(null);
      const [loadedPins, loadedPartners] = await Promise.all([
        listDestinationCuratedPinsFn({
          data: {
            city: city.trim() || undefined,
            destinationSlug: destinationSlug || undefined,
            storeId: storeId || undefined,
          },
        }),
        city.trim() ? listPlatformPartnerStoresByCityFn({ data: { city: city.trim() } }) : Promise.resolve([]),
      ]);
      setPins(loadedPins);
      setPartnerStores(loadedPartners);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro ao carregar pontos do mapa.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPins();
  }, [city, destinationSlug, storeId]);

  const handleSavePin = async () => {
    if (!city.trim()) {
      toast.error("Informe a cidade do destino antes de cadastrar pontos no mapa.");
      return;
    }
    if (title.trim().length < 2) {
      toast.error("Informe o nome do ponto turístico ou parceiro.");
      return;
    }

    const firstVideo = galleryMedia.find((m) => m.type === "video")?.url || null;
    const effectiveCover =
      coverImageUrl.trim() || galleryMedia.find((m) => m.type === "image")?.url || null;

    try {
      setSaving(true);
      await upsertDestinationCuratedPinFn({
        data: {
          id: editingPinId || undefined,
          destinationSlug: destinationSlug || null,
          city: city.trim(),
          state: state.trim() || null,
          country: country.trim() || "Brasil",
          pinType,
          title: title.trim(),
          description: description.trim() || null,
          address: address.trim() || null,
          latitude: latNum,
          longitude: lngNum,
          coverImageUrl: effectiveCover,
          videoUrl: firstVideo,
          priceLabel: priceLabel.trim() || null,
          suggestedDay: suggestedDay ? Number(suggestedDay) : null,
          suggestedTime: suggestedTime.trim() || null,
          isIncludedInTour: isIncluded,
          partnerStoreId: partnerStoreId || null,
          partnerMenuUrl: partnerMenuUrl.trim() || null,
          exclusiveDiscountLabel: discountLabel.trim() || null,
          exclusiveCouponCode: couponCode.trim() || null,
          media: galleryMedia.map((m) => ({
            type: m.type === "video" ? "video" : "image",
            url: m.url,
            caption: m.caption,
          })),
          sortOrder: pins.length,
        },
      });
      toast.success(editingPinId ? "Ponto atualizado no mapa!" : "Ponto adicionado ao mapa interativo!");
      resetForm();
      await loadPins();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar ponto no mapa.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePin = async (id: string) => {
    try {
      await deleteDestinationCuratedPinFn({ data: { id } });
      toast.success("Ponto removido do mapa.");
      if (editingPinId === id) resetForm();
      setPins((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      toast.error(err?.message || "Erro ao remover ponto.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl bg-muted/20 border border-border space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-2">
              <Compass className="size-4 text-primary" />
              <span>
                {editingPinId ? "Editar Ponto no Mapa" : `Adicionar Ponto no Mapa (${city || "Destino"})`}
              </span>
            </h4>
            <p className="text-xs text-muted-foreground">
              Clique no mapa para definir a posição exata e envie fotos/vídeos reais diretamente para o bucket.
            </p>
          </div>
          {editingPinId && (
            <Button
              type="button"
              variant="outline"
              onClick={resetForm}
              className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2"
            >
              <X className="size-4" />
              <span>Cancelar Edição</span>
            </Button>
          )}
        </div>

        {/* Mapa Clicável Nativo para Escolher Coordenada Exata */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-bold">Clique no mapa para posicionar o pin</Label>
            <span className="text-2xs font-mono text-muted-foreground">
              {latNum.toFixed(5)}, {lngNum.toFixed(5)}
            </span>
          </div>
          <div className="h-52 rounded-xl overflow-hidden border border-border">
            <MapLibreCanvas
              center={{ lat: latNum, lng: lngNum }}
              zoom={12}
              markers={[
                ...pins.map((p) => ({
                  id: p.id,
                  lat: p.latitude,
                  lng: p.longitude,
                  title: p.title,
                  category: p.pin_type,
                })),
                {
                  id: "draft-pin",
                  lat: latNum,
                  lng: lngNum,
                  title: title || "Novo Ponto",
                },
              ]}
              selectedMarkerId="draft-pin"
              onMapClick={(lat, lng) => {
                setLatNum(lat);
                setLngNum(lng);
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label className="text-xs font-bold">Tipo do Ponto</Label>
            <select
              value={pinType}
              onChange={(e) => setPinType(e.target.value as DestinationPinType)}
              className="w-full h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold"
            >
              {PIN_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold">Nome do Local / Restaurante / Praia *</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Parque Unipraias, Restaurante Porto Cabral"
              className="h-11 text-xs rounded-lg"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold">Faixa de Preço / Ingresso</Label>
            <Input
              value={priceLabel}
              onChange={(e) => setPriceLabel(e.target.value)}
              placeholder="Ex: R$ 80 / pessoa ou Gratuito"
              className="h-11 text-xs rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-2">
              <Label className="text-xs font-bold">Dia Sugerido</Label>
              <Input
                type="number"
                min={1}
                max={60}
                value={suggestedDay}
                onChange={(e) => setSuggestedDay(e.target.value)}
                placeholder="Ex: 2"
                className="h-11 text-xs font-mono rounded-lg"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold">Horário</Label>
              <Input
                value={suggestedTime}
                onChange={(e) => setSuggestedTime(e.target.value)}
                placeholder="Ex: 14:00"
                className="h-11 text-xs font-mono rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold">Vincular Loja/Restaurante da Plataforma</Label>
            <select
              value={partnerStoreId}
              onChange={(e) => {
                const id = e.target.value;
                setPartnerStoreId(id);
                const found = partnerStores.find((s) => s.id === id);
                if (found) {
                  if (!title) setTitle(found.name);
                  setPartnerMenuUrl(`/loja/${found.slug}`);
                }
              }}
              className="w-full h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold"
            >
              <option value="">Nenhum vínculo automático</option>
              {partnerStores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.category || "Parceiro"})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold">Link do Cardápio / Vitrine</Label>
            <Input
              value={partnerMenuUrl}
              onChange={(e) => setPartnerMenuUrl(e.target.value)}
              placeholder="/loja/restaurante-parceiro"
              className="h-11 text-xs rounded-lg"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold">Benefício Exclusivo Clientes</Label>
            <Input
              value={discountLabel}
              onChange={(e) => setDiscountLabel(e.target.value)}
              placeholder="Ex: 15% OFF no almoço"
              className="h-11 text-xs rounded-lg"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-bold">Código do Cupom Exclusivo</Label>
            <Input
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder="Ex: VIAJANTE15"
              className="h-11 text-xs font-mono uppercase rounded-lg"
            />
          </div>
        </div>

        {/* Upload Nativo para Bucket Supabase (Capa + Galeria Fotos/Vídeos) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/60">
          <div className="space-y-2">
            <ImageUpload
              label="Foto de Capa do Ponto (Bucket)"
              bucket="destination-media"
              aspectPreset="widescreen"
              value={coverImageUrl}
              onChange={(url) => setCoverImageUrl(url)}
              onRemove={() => setCoverImageUrl("")}
            />
          </div>
          <div className="space-y-2">
            <MediaGalleryField
              label="Galeria de Fotos & Vídeos (Bucket)"
              items={galleryMedia}
              onChange={setGalleryMedia}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-bold">Endereço</Label>
          <Input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Av. Atlântica, 1200"
            className="h-11 text-xs rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-bold">Descrição e Dicas da Agência</Label>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="O que fazer, melhores horários e dicas para o viajante..."
            className="text-xs rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
          <div className="flex items-center gap-3">
            <Switch checked={isIncluded} onCheckedChange={setIsIncluded} />
            <span className="text-xs text-foreground font-semibold">
              Parada inclusa no roteiro terrestre (desmarque para sugestão livre)
            </span>
          </div>

          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={handleSavePin}
            className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2"
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Plus className="size-4" />
            )}
            <span>{editingPinId ? "Atualizar Ponto" : "Adicionar ao Mapa"}</span>
          </Button>
        </div>
      </div>

      {/* Lista de Pins Cadastrados */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h5 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Pontos Cadastrados no Mapa ({pins.length})
          </h5>
          {partnerStores.length > 0 && (
            <Badge variant="outline" className="text-2xs gap-1">
              <Store className="size-3" /> {partnerStores.length} parceiro(s) Waesy na cidade
            </Badge>
          )}
        </div>

        {loading ? (
          <div className="h-24 rounded-xl bg-muted/40 animate-pulse motion-reduce:animate-none" />
        ) : errorMsg ? (
          <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/5 text-xs text-destructive flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <Button type="button" variant="outline" onClick={loadPins} className="h-11 min-h-11 px-3 text-xs">
              Tentar novamente
            </Button>
          </div>
        ) : pins.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-border text-center space-y-1">
            <MapPin className="size-6 mx-auto text-muted-foreground" />
            <p className="text-xs font-bold text-foreground">Nenhum ponto cadastrado para {city || "este destino"}</p>
            <p className="text-xs text-muted-foreground">
              Adicione pontos turísticos, praias e restaurantes parceiros acima para enriquecer o mapa do viajante.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {pins.map((pin) => (
              <div
                key={pin.id}
                className="p-3 rounded-xl border border-border bg-card flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {pin.cover_image_url && (
                    <img
                      src={pin.cover_image_url}
                      alt={pin.title}
                      className="size-11 rounded-lg object-cover border border-border shrink-0"
                    />
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-foreground truncate">{pin.title}</span>
                      <Badge variant="outline" className="text-2xs">
                        {PIN_TYPE_OPTIONS.find((o) => o.value === pin.pin_type)?.label || pin.pin_type}
                      </Badge>
                      {pin.exclusive_discount_label && (
                        <Badge variant="secondary" className="text-2xs gap-1">
                          <Tag className="size-3" /> {pin.exclusive_discount_label}
                        </Badge>
                      )}
                    </div>
                    <p className="text-2xs text-muted-foreground truncate">
                      {pin.address || `${pin.latitude.toFixed(4)}, ${pin.longitude.toFixed(4)}`}
                      {pin.price_label ? ` • ${pin.price_label}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleEditPin(pin)}
                    aria-label={`Editar ${pin.title}`}
                    className="size-11 min-h-11 min-w-11 rounded-lg shrink-0"
                  >
                    <Edit2 className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleDeletePin(pin.id)}
                    aria-label={`Remover ${pin.title}`}
                    className="size-11 min-h-11 min-w-11 rounded-lg text-destructive hover:bg-destructive/10 shrink-0"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
