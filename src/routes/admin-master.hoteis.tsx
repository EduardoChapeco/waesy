import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Building2,
  ExternalLink,
  Globe,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  deleteMasterHotel,
  listMasterHotels,
  upsertMasterHotel,
} from "@/services/master-catalog.functions";
import { mineHotelStructuredData } from "@/services/hotel-mining.functions";
import { lookupHotelCnpjOfficial } from "@/services/travel-catalog.functions";
import { slugifyHotelName } from "@/lib/data/hotels-resorts-catalog";
import { GlobalCatalogMinerPanel } from "@/components/admin/GlobalCatalogMinerPanel";

interface MasterHotelRoomForm {
  id: string;
  name: string;
  description: string;
  size_m2: number;
  bedding: string;
  max_guests: number;
  amenities: string[];
  cover_photo_url: string;
}

interface MasterHotelSectionForm {
  id: string;
  type: "photo_text";
  title: string;
  content_text: string;
}

export const Route = createFileRoute("/admin-master/hoteis")({
  head: () => ({ meta: [{ title: "Catálogo Global de Hotéis | Admin Master" }] }),
  loader: async () => {
    try {
      const res = await listMasterHotels({ data: { limit: 100 } });
      return { hotels: res?.hotels || [] };
    } catch {
      return { hotels: [] };
    }
  },
  component: AdminMasterHotelsPage,
});

function AdminMasterHotelsPage() {
  const loaderData = Route.useLoaderData() as { hotels: any[] };
  const [hotels, setHotels] = useState<any[]>(loaderData.hotels || []);
  const [search, setSearch] = useState("");
  const [mineUrl, setMineUrl] = useState("");
  const [isMining, setIsMining] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [stars, setStars] = useState(4);
  const [cnpj, setCnpj] = useState("");
  const [instagramHandle, setInstagramHandle] = useState("");
  const [website, setWebsite] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [coverPhotoUrl, setCoverPhotoUrl] = useState("");
  const [description, setDescription] = useState("");
  const [isLockedByEditor, setIsLockedByEditor] = useState(true);
  const [roomCategories, setRoomCategories] = useState<MasterHotelRoomForm[]>([]);
  const [customSections, setCustomSections] = useState<MasterHotelSectionForm[]>([]);

  const reloadHotels = async (query?: string) => {
    try {
      const res = await listMasterHotels({
        data: { search: query || undefined, limit: 100 },
      });
      setHotels(res?.hotels || []);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao recarregar hotéis.");
    }
  };

  const openCreate = () => {
    setEditingId(undefined);
    setName("");
    setCity("");
    setState("");
    setStars(4);
    setCnpj("");
    setInstagramHandle("");
    setWebsite("");
    setPhone("");
    setAddress("");
    setCoverPhotoUrl("");
    setDescription("");
    setIsLockedByEditor(true);
    setRoomCategories([]);
    setCustomSections([]);
    setSheetOpen(true);
  };

  const openEdit = (h: any) => {
    setEditingId(h.id);
    setName(h.name || "");
    setCity(h.city || "");
    setState(h.state || "");
    setStars(Number(h.stars || 4));
    setCnpj(h.cnpj || "");
    setInstagramHandle(h.instagram_handle || "");
    setWebsite(h.website || "");
    setPhone(h.phone || "");
    setAddress(h.address || "");
    setCoverPhotoUrl(h.cover_photo_url || "");
    setDescription(h.description || "");
    setIsLockedByEditor(Boolean(h.is_locked_by_editor ?? true));
    setRoomCategories(
      Array.isArray(h.room_categories)
        ? h.room_categories.map((rc: any, idx: number) => ({
            id: rc.id || `rm_${idx}`,
            name: rc.name || "",
            description: rc.description || "",
            size_m2: Number(rc.size_m2 || 0),
            bedding: rc.bedding || "",
            max_guests: Number(rc.max_guests || 2),
            amenities: Array.isArray(rc.amenities) ? rc.amenities : [],
            cover_photo_url: rc.cover_photo_url || "",
          }))
        : [],
    );
    setCustomSections(
      Array.isArray(h.custom_sections)
        ? h.custom_sections.map((sec: any, idx: number) => ({
            id: sec.id || `sec_${idx}`,
            type: "photo_text" as const,
            title: sec.title || "",
            content_text: sec.content_text || "",
          }))
        : [],
    );
    setSheetOpen(true);
  };

  const handleMineFromUrl = async () => {
    if (!mineUrl.trim()) {
      toast.error("Informe uma URL válida (Site Oficial, Zarpo, Booking ou TripAdvisor).");
      return;
    }
    setIsMining(true);
    try {
      const res = await mineHotelStructuredData({
        data: { url: mineUrl.trim(), autoSaveToBank: true },
      });
      toast.success(`Hotel minerado e sincronizado: ${res.hotel.name}`);
      setMineUrl("");
      await reloadHotels(search);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao minerar URL.");
    } finally {
      setIsMining(false);
    }
  };

  const handleValidateCnpj = async () => {
    const digits = cnpj.replace(/\D/g, "");
    if (digits.length !== 14) {
      toast.error("Informe um CNPJ com 14 dígitos.");
      return;
    }
    try {
      const info = await lookupHotelCnpjOfficial({ data: { cnpj: digits } });
      setCnpj(info.cnpj);
      if (!address && info.address) setAddress(info.address);
      if (!city && info.city) setCity(info.city);
      if (!state && info.state) setState(info.state);
      if (!phone && info.phone) setPhone(info.phone);
      toast.success(`CNPJ validado: ${info.razao_social || info.cnpj}`);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao validar CNPJ.");
    }
  };

  const handleSave = async () => {
    if (!name.trim() || !city.trim() || !state.trim()) {
      toast.error("Preencha nome, cidade e estado.");
      return;
    }
    setIsSaving(true);
    try {
      await upsertMasterHotel({
        data: {
          id: editingId,
          name: name.trim(),
          city: city.trim(),
          state: state.trim().toUpperCase(),
          country: "Brasil",
          stars,
          description: description.trim(),
          coverPhotoUrl: coverPhotoUrl.trim(),
          phone: phone.trim() || undefined,
          website: website.trim() || undefined,
          cnpj: cnpj.trim() || null,
          instagramHandle: instagramHandle.trim() || null,
          address: address.trim(),
          isLockedByEditor,
          roomCategories,
          customSections,
          isActive: true,
        },
      });
      toast.success("Hotel salvo e sincronizado com o banco canônico global.");
      setSheetOpen(false);
      await reloadHotels(search);
    } catch (err: any) {
      toast.error(err?.message || "Falha ao salvar hotel.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMasterHotel({ data: { id } });
      toast.success("Hotel removido.");
      setHotels((prev) => prev.filter((h) => h.id !== id));
    } catch (err: any) {
      toast.error(err?.message || "Falha ao remover hotel.");
    }
  };

  const filtered = hotels.filter((h) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(h.name || "").toLowerCase().includes(q) ||
      String(h.city || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-6xl px-0 sm:px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-foreground">Catálogo Global de Hotéis</h1>
          <p className="text-sm text-muted-foreground">
            Curadoria master de hotéis, resorts, pousadas, quartos e páginas públicas.
          </p>
        </div>
        <Button
          type="button"
          onClick={openCreate}
          className="h-11 min-h-11 px-4 rounded-lg font-semibold cursor-pointer"
        >
          <Plus className="size-4 mr-2" />
          Novo Hotel
        </Button>
      </div>

      {/* Mineração Multi-Fonte por URL */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-primary" />
          <span>Minerar e Sincronizar por URL (Site Oficial, Zarpo, Booking, TripAdvisor)</span>
        </Label>
        <div className="flex flex-col sm:flex-row gap-3">
          <Input
            value={mineUrl}
            onChange={(e) => setMineUrl(e.target.value)}
            placeholder="https://www.zarpo.com.br/hotel/..."
            className="h-11 rounded-lg bg-background flex-1"
          />
          <Button
            type="button"
            variant="outline"
            disabled={isMining}
            onClick={handleMineFromUrl}
            className="h-11 min-h-11 px-4 rounded-lg font-semibold cursor-pointer shrink-0"
          >
            <Globe className="size-4 mr-2" />
            {isMining ? "Minerando..." : "Extrair e Salvar"}
          </Button>
        </div>
      </div>

      {/* Busca */}
      <div className="flex gap-3">
        <div className="relative flex-1">
          <Search className="size-4 text-muted-foreground absolute left-3 top-3.5" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por nome ou cidade..."
            className="h-11 pl-10 rounded-lg bg-background"
          />
        </div>
      </div>

      {/* Grade de Hotéis */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center space-y-2">
          <Building2 className="size-8 mx-auto text-muted-foreground" />
          <p className="text-sm font-semibold text-foreground">Nenhum hotel encontrado</p>
          <p className="text-xs text-muted-foreground">
            Adicione manualmente ou informe uma URL acima para importar o primeiro estabelecimento.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((h) => {
            const slug = h.canonical_slug || slugifyHotelName(h.name || "");
            const roomsCount = Array.isArray(h.room_categories) ? h.room_categories.length : 0;
            return (
              <div
                key={h.id}
                className="rounded-lg border border-border bg-card p-4 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-base font-bold text-foreground break-words">{h.name}</h2>
                    <p className="text-xs text-muted-foreground">
                      {h.city}{h.state ? `, ${h.state}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Badge variant="secondary" className="text-xs">
                        {roomsCount} quarto(s)
                      </Badge>
                      {h.cnpj && (
                        <Badge variant="outline" className="text-xs font-mono">
                          CNPJ Verificado
                        </Badge>
                      )}
                      {h.is_locked_by_editor && (
                        <Badge variant="outline" className="text-xs">
                          Travado
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                  <a
                    href={`/turismo/hoteis/${slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 h-11 min-h-11 px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>Página Pública</span>
                    <ExternalLink className="size-3.5" />
                  </a>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openEdit(h)}
                      className="h-11 min-h-11 px-4 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Editar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label="Excluir hotel"
                      onClick={() => handleDelete(h.id)}
                      className="h-11 min-h-11 w-11 p-0 text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <GlobalCatalogMinerPanel onCommitted={() => void reloadHotels(search)} />

      {/* Drawer de Edição Master */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto space-y-6">
          <SheetHeader>
            <SheetTitle>{editingId ? "Editar Hotel Canônico" : "Novo Hotel Canônico"}</SheetTitle>
            <SheetDescription>
              Alterações sincronizam diretamente com global_hotels, hotel_rooms e a página pública.
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Nome Oficial</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-1">
                <Label>Cidade</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-1">
                <Label>UF</Label>
                <Input value={state} onChange={(e) => setState(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-1">
                <Label>Estrelas (1 a 5)</Label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={stars}
                  onChange={(e) => setStars(Number(e.target.value) || 4)}
                  className="h-11"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>CNPJ</Label>
                <div className="flex gap-2">
                  <Input
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="h-11 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleValidateCnpj}
                    className="h-11 min-h-11 px-3 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    Validar
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Instagram</Label>
                <Input
                  value={instagramHandle}
                  onChange={(e) => setInstagramHandle(e.target.value)}
                  placeholder="@hotel"
                  className="h-11"
                />
              </div>
              <div className="space-y-1">
                <Label>Site Oficial</Label>
                <Input value={website} onChange={(e) => setWebsite(e.target.value)} className="h-11" />
              </div>
              <div className="space-y-1">
                <Label>Telefone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11" />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Endereço Completo</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} className="h-11" />
            </div>

            <div className="space-y-1">
              <Label>Foto de Capa (URL real)</Label>
              <Input
                value={coverPhotoUrl}
                onChange={(e) => setCoverPhotoUrl(e.target.value)}
                className="h-11"
              />
            </div>

            <div className="space-y-1">
              <Label>Descrição</Label>
              <Textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 p-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Travar edições manuais</Label>
                <p className="text-xs text-muted-foreground">
                  Bloqueia sobrescrita automática em futuras minerações.
                </p>
              </div>
              <input
                type="checkbox"
                checked={isLockedByEditor}
                onChange={(e) => setIsLockedByEditor(e.target.checked)}
                aria-label="Travar edições manuais"
                className="size-5 accent-primary cursor-pointer"
              />
            </div>

            {/* Quartos */}
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-sm font-bold">Categorias de Quartos ({roomCategories.length})</Label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setRoomCategories((prev) => [
                      ...prev,
                      {
                        id: `rm_${Date.now()}`,
                        name: "",
                        description: "",
                        size_m2: 24,
                        bedding: "1 Cama Casal",
                        max_guests: 2,
                        amenities: [],
                        cover_photo_url: "",
                      },
                    ])
                  }
                  className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="size-3.5 mr-1" />
                  Adicionar Quarto
                </Button>
              </div>

              {roomCategories.map((rm, idx) => (
                <div key={rm.id} className="space-y-2 rounded-lg bg-muted/30 p-3">
                  <div className="flex items-center gap-2">
                    <Input
                      value={rm.name}
                      onChange={(e) => {
                        const next = [...roomCategories];
                        next[idx] = { ...rm, name: e.target.value };
                        setRoomCategories(next);
                      }}
                      placeholder="Nome do quarto (ex: Gran Standard)"
                      className="h-11"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label="Remover quarto"
                      onClick={() => setRoomCategories((prev) => prev.filter((_, i) => i !== idx))}
                      className="h-11 min-h-11 w-11 p-0 text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      type="number"
                      value={rm.size_m2}
                      onChange={(e) => {
                        const next = [...roomCategories];
                        next[idx] = { ...rm, size_m2: Number(e.target.value) || 0 };
                        setRoomCategories(next);
                      }}
                      placeholder="m²"
                      className="h-11"
                    />
                    <Input
                      value={rm.bedding}
                      onChange={(e) => {
                        const next = [...roomCategories];
                        next[idx] = { ...rm, bedding: e.target.value };
                        setRoomCategories(next);
                      }}
                      placeholder="Camas"
                      className="h-11"
                    />
                    <Input
                      type="number"
                      value={rm.max_guests}
                      onChange={(e) => {
                        const next = [...roomCategories];
                        next[idx] = { ...rm, max_guests: Number(e.target.value) || 2 };
                        setRoomCategories(next);
                      }}
                      placeholder="Hóspedes"
                      className="h-11"
                    />
                  </div>
                  <Input
                    value={rm.cover_photo_url}
                    onChange={(e) => {
                      const next = [...roomCategories];
                      next[idx] = { ...rm, cover_photo_url: e.target.value };
                      setRoomCategories(next);
                    }}
                    placeholder="URL da foto principal do quarto"
                    className="h-11"
                  />
                  <Textarea
                    rows={2}
                    value={rm.description}
                    onChange={(e) => {
                      const next = [...roomCategories];
                      next[idx] = { ...rm, description: e.target.value };
                      setRoomCategories(next);
                    }}
                    placeholder="Descrição detalhada do quarto..."
                  />
                </div>
              ))}
            </div>

            {/* Seções Customizáveis */}
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-sm font-bold">Seções Customizáveis ({customSections.length})</Label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setCustomSections((prev) => [
                      ...prev,
                      {
                        id: `sec_${Date.now()}`,
                        type: "photo_text",
                        title: "",
                        content_text: "",
                      },
                    ])
                  }
                  className="h-11 min-h-11 px-3 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="size-3.5 mr-1" />
                  Adicionar Seção
                </Button>
              </div>
              {customSections.map((sec, idx) => (
                <div key={sec.id} className="space-y-2 rounded-lg bg-muted/30 p-3">
                  <div className="flex items-center gap-2">
                    <Input
                      value={sec.title}
                      onChange={(e) => {
                        const next = [...customSections];
                        next[idx] = { ...sec, title: e.target.value };
                        setCustomSections(next);
                      }}
                      placeholder="Título da seção"
                      className="h-11"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label="Remover seção"
                      onClick={() => setCustomSections((prev) => prev.filter((_, i) => i !== idx))}
                      className="h-11 min-h-11 w-11 p-0 text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <Textarea
                    rows={2}
                    value={sec.content_text}
                    onChange={(e) => {
                      const next = [...customSections];
                      next[idx] = { ...sec, content_text: e.target.value };
                      setCustomSections(next);
                    }}
                    placeholder="Conteúdo da seção..."
                  />
                </div>
              ))}
            </div>
          </div>

          <SheetFooter className="pt-4">
            <Button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="h-11 min-h-11 w-full rounded-lg font-bold cursor-pointer"
            >
              {isSaving ? "Salvando..." : "Salvar Alterações"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
