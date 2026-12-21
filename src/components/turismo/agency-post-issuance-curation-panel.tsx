import { useState } from "react";
import {
  Plus,
  Trash2,
  Calendar,
  MapPin,
  PhoneCall,
  Compass,
  DollarSign,
  ClipboardCheck,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { formatMoney, parseReaisToCents } from "@/lib/money";
import { updateTripPortalCustomization } from "@/services/travel-lifecycle.functions";

export interface AgencyPostIssuanceCurationProps {
  tripId: string;
  initialPortalContent: Record<string, any>;
  onSaved?: () => void;
}

export function AgencyPostIssuanceCurationPanel({
  tripId,
  initialPortalContent,
  onSaved,
}: AgencyPostIssuanceCurationProps) {
  const [extraFees, setExtraFees] = useState<any[]>(
    Array.isArray(initialPortalContent?.extra_fees) ? initialPortalContent.extra_fees : [],
  );
  const [procedures, setProcedures] = useState<any[]>(
    Array.isArray(initialPortalContent?.required_procedures) ? initialPortalContent.required_procedures : [],
  );
  const [meetings, setMeetings] = useState<any[]>(
    Array.isArray(initialPortalContent?.trip_meetings) ? initialPortalContent.trip_meetings : [],
  );
  const [curatedTours, setCuratedTours] = useState<any[]>(
    Array.isArray(initialPortalContent?.curated_tours) ? initialPortalContent.curated_tours : [],
  );
  const [curatedPlaces, setCuratedPlaces] = useState<any[]>(
    Array.isArray(initialPortalContent?.curated_places) ? initialPortalContent.curated_places : [],
  );
  const [localContacts, setLocalContacts] = useState<any[]>(
    Array.isArray(initialPortalContent?.local_contacts) ? initialPortalContent.local_contacts : [],
  );
  const [customSteps, setCustomSteps] = useState<any[]>(
    Array.isArray(initialPortalContent?.custom_steps) ? initialPortalContent.custom_steps : [],
  );
  const [countdownTheme, setCountdownTheme] = useState<"classic" | "minimal" | "highlight">(
    initialPortalContent?.countdown_theme === "minimal" || initialPortalContent?.countdown_theme === "highlight"
      ? initialPortalContent.countdown_theme
      : "classic",
  );

  // Form states
  const [feeTitle, setFeeTitle] = useState("");
  const [feeAmountReais, setFeeAmountReais] = useState("");
  const [feeDueDate, setFeeDueDate] = useState("");
  const [feePayer, setFeePayer] = useState<"client" | "agency">("client");

  const [procTitle, setProcTitle] = useState("");
  const [procDeadline, setProcDeadline] = useState("");
  const [procUrl, setProcUrl] = useState("");
  const [procInstructions, setProcInstructions] = useState("");

  const [meetTitle, setMeetTitle] = useState("");
  const [meetDate, setMeetDate] = useState("");
  const [meetConsultant, setMeetConsultant] = useState("");
  const [meetUrl, setMeetUrl] = useState("");

  const [tourTitle, setTourTitle] = useState("");
  const [tourPrice, setTourPrice] = useState("");
  const [tourBestTime, setTourBestTime] = useState("");
  const [tourDesc, setTourDesc] = useState("");

  const [placeName, setPlaceName] = useState("");
  const [placeCat, setPlaceCat] = useState("Restaurante");
  const [placePrice, setPlacePrice] = useState("");
  const [placeTip, setPlaceTip] = useState("");
  const [placeMaps, setPlaceMaps] = useState("");

  const [contactRole, setContactRole] = useState("Guia na Cidade");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactWhatsapp, setContactWhatsapp] = useState("");

  const [stepTitle, setStepTitle] = useState("");
  const [stepDueDate, setStepDueDate] = useState("");
  const [stepNotes, setStepNotes] = useState("");

  const [isSaving, setIsSaving] = useState(false);

  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      await updateTripPortalCustomization({
        data: {
          tripId,
          extraFees,
          tripMeetings: meetings,
          curatedTours,
          curatedPlaces,
          localContacts,
          customSteps,
          countdownTheme,
        },
      });
      toast.success("Operação pós-emissão, pré-embarque e curadoria sincronizados com o Portal e App!");
      onSaved?.();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao salvar curadoria e pré-embarque.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="pt-5 border-t border-border/60 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border/60">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-foreground">
            Pós-Emissão, Pré-Embarque e Curadoria da Agência
          </h3>
          <p className="text-xs text-muted-foreground">
            Taxas extras, reuniões, etapas, mapa de restaurantes e contatos locais visíveis em Minha Viagem e no App PWA.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={isSaving}
          onClick={handleSaveAll}
          className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isSaving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : null}
          <span>Salvar Curadoria e Operação</span>
        </Button>
      </div>

      {/* 1. Taxas e Tarifas Extras Pendentes */}
      <div className="space-y-3">
        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
          <DollarSign className="size-4 text-primary" />
          <span>1. Taxas, Tarifas e Impostos Extras ({extraFees.length})</span>
        </Label>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <Input
            value={feeTitle}
            onChange={(e) => setFeeTitle(e.target.value)}
            placeholder="Ex: Taxa Ambiental / Bagagem"
            className="h-11 text-xs sm:col-span-2"
          />
          <Input
            type="number"
            value={feeAmountReais}
            onChange={(e) => setFeeAmountReais(e.target.value)}
            placeholder="Valor (R$)"
            className="h-11 text-xs font-mono"
          />
          <Input
            type="date"
            value={feeDueDate}
            onChange={(e) => setFeeDueDate(e.target.value)}
            className="h-11 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!feeTitle.trim()) return;
              const cents = parseReaisToCents(feeAmountReais, true) ?? 0;
              setExtraFees((prev) => [
                ...prev,
                {
                  id: `ef_${Date.now()}`,
                  title: feeTitle.trim(),
                  amount_cents: Math.max(0, cents),
                  due_date: feeDueDate || null,
                  payer: feePayer,
                  status: "pending",
                },
              ]);
              setFeeTitle("");
              setFeeAmountReais("");
              setFeeDueDate("");
            }}
            className="h-11 min-h-11 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Taxa</span>
          </Button>
        </div>
        {extraFees.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {extraFees.map((f, idx) => (
              <div key={f.id || idx} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2">
                <div className="space-y-1">
                  <span className="font-bold text-foreground block">{f.title}</span>
                  <span className="text-muted-foreground font-mono">
                    {formatMoney(f.amount_cents || 0)} · {f.status === "paid" ? "Quitado" : "Pendente"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setExtraFees((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, status: it.status === "paid" ? "pending" : "paid" } : it,
                        ),
                      )
                    }
                    className="h-11 min-h-11 px-2 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {f.status === "paid" ? "Reabrir" : "Quitar"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setExtraFees((prev) => prev.filter((_, i) => i !== idx))}
                    className="h-11 min-h-11 px-2 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Procedimentos Obrigatórios */}
      <div className="space-y-3 pt-4 border-t border-border/50">
        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
          <ClipboardCheck className="size-4 text-primary" />
          <span>2. Procedimentos Obrigatórios e Prazos ({procedures.length})</span>
        </Label>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <Input
            value={procTitle}
            onChange={(e) => setProcTitle(e.target.value)}
            placeholder="Ex: Emitir e-Visa / Vacina CIVP"
            className="h-11 text-xs"
          />
          <Input
            type="date"
            value={procDeadline}
            onChange={(e) => setProcDeadline(e.target.value)}
            className="h-11 text-xs"
          />
          <Input
            value={procUrl}
            onChange={(e) => setProcUrl(e.target.value)}
            placeholder="Link oficial (https://...)"
            className="h-11 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!procTitle.trim()) return;
              setProcedures((prev) => [
                ...prev,
                {
                  id: `rp_${Date.now()}`,
                  title: procTitle.trim(),
                  deadline: procDeadline || null,
                  official_url: procUrl.trim() || null,
                  instructions: procInstructions.trim() || null,
                  status: "pendente",
                },
              ]);
              setProcTitle("");
              setProcDeadline("");
              setProcUrl("");
              setProcInstructions("");
            }}
            className="h-11 min-h-11 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Tarefa</span>
          </Button>
        </div>
        {procedures.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {procedures.map((p, idx) => (
              <div key={p.id || idx} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2">
                <div className="space-y-1">
                  <span className="font-bold text-foreground block">{p.title}</span>
                  <Badge variant="outline" className="text-2xs">
                    {p.status} {p.deadline ? `· Prazo ${p.deadline}` : ""}
                  </Badge>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setProcedures((prev) =>
                        prev.map((it, i) =>
                          i === idx ? { ...it, status: it.status === "concluido" ? "pendente" : "concluido" } : it,
                        ),
                      )
                    }
                    className="h-11 min-h-11 px-2 text-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {p.status === "concluido" ? "Reabrir" : "Aprovar"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setProcedures((prev) => prev.filter((_, i) => i !== idx))}
                    className="h-11 min-h-11 px-2 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Reuniões de Pré-Embarque */}
      <div className="space-y-3 pt-4 border-t border-border/50">
        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
          <Calendar className="size-4 text-primary" />
          <span>3. Reuniões de Alinhamento / Pré-Embarque ({meetings.length})</span>
        </Label>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <Input
            value={meetTitle}
            onChange={(e) => setMeetTitle(e.target.value)}
            placeholder="Título da reunião"
            className="h-11 text-xs"
          />
          <Input
            type="datetime-local"
            value={meetDate}
            onChange={(e) => setMeetDate(e.target.value)}
            className="h-11 text-xs"
          />
          <Input
            value={meetUrl}
            onChange={(e) => setMeetUrl(e.target.value)}
            placeholder="Link Meet/Zoom ou Endereço"
            className="h-11 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!meetTitle.trim() || !meetDate) return;
              setMeetings((prev) => [
                ...prev,
                {
                  id: `tm_${Date.now()}`,
                  title: meetTitle.trim(),
                  scheduled_at: meetDate,
                  consultant_name: meetConsultant.trim() || null,
                  meeting_url_or_address: meetUrl.trim() || null,
                  confirmed: false,
                },
              ]);
              setMeetTitle("");
              setMeetDate("");
              setMeetConsultant("");
              setMeetUrl("");
            }}
            className="h-11 min-h-11 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Agendar Reunião</span>
          </Button>
        </div>
        {meetings.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {meetings.map((m, idx) => (
              <div key={m.id || idx} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2">
                <div className="space-y-1">
                  <span className="font-bold text-foreground block">{m.title}</span>
                  <span className="text-muted-foreground font-mono">
                    {m.scheduled_at} · {m.confirmed ? "Presença Confirmada" : "Aguardando Cliente"}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setMeetings((prev) => prev.filter((_, i) => i !== idx))}
                  className="h-11 min-h-11 px-2 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Passeios Indicados pela Agência */}
      <div className="space-y-3 pt-4 border-t border-border/50">
        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
          <Compass className="size-4 text-primary" />
          <span>4. Passeios Indicados pela Agência ({curatedTours.length})</span>
        </Label>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <Input
            value={tourTitle}
            onChange={(e) => setTourTitle(e.target.value)}
            placeholder="Nome do passeio indicado"
            className="h-11 text-xs"
          />
          <Input
            value={tourPrice}
            onChange={(e) => setTourPrice(e.target.value)}
            placeholder="Faixa de preço (Ex: R$ 180)"
            className="h-11 text-xs"
          />
          <Input
            value={tourBestTime}
            onChange={(e) => setTourBestTime(e.target.value)}
            placeholder="Melhor horário (Ex: Manhã)"
            className="h-11 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!tourTitle.trim()) return;
              setCuratedTours((prev) => [
                ...prev,
                {
                  id: `ct_${Date.now()}`,
                  title: tourTitle.trim(),
                  price_range: tourPrice.trim() || null,
                  best_time: tourBestTime.trim() || null,
                  description: tourDesc.trim() || null,
                },
              ]);
              setTourTitle("");
              setTourPrice("");
              setTourBestTime("");
              setTourDesc("");
            }}
            className="h-11 min-h-11 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Indicar Passeio</span>
          </Button>
        </div>
        {curatedTours.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {curatedTours.map((ct, idx) => (
              <div key={ct.id || idx} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-foreground block">{ct.title}</span>
                  <span className="text-muted-foreground">
                    {[ct.price_range, ct.best_time].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCuratedTours((prev) => prev.filter((_, i) => i !== idx))}
                  className="h-11 min-h-11 px-2 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Mapa & Restaurantes / Pontos Curados */}
      <div className="space-y-3 pt-4 border-t border-border/50">
        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
          <MapPin className="size-4 text-primary" />
          <span>5. Mapa de Restaurantes e Pontos Curados ({curatedPlaces.length})</span>
        </Label>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <Input
            value={placeName}
            onChange={(e) => setPlaceName(e.target.value)}
            placeholder="Nome do restaurante/ponto"
            className="h-11 text-xs"
          />
          <select
            value={placeCat}
            onChange={(e) => setPlaceCat(e.target.value)}
            className="h-11 px-3 rounded-md border border-input bg-background text-xs"
          >
            <option value="Restaurante">Restaurante</option>
            <option value="Café">Café</option>
            <option value="Praia">Praia</option>
            <option value="Mirante">Mirante</option>
            <option value="Ponto">Ponto Turístico</option>
          </select>
          <Input
            value={placeTip}
            onChange={(e) => setPlaceTip(e.target.value)}
            placeholder="Dica da agência"
            className="h-11 text-xs"
          />
          <Input
            value={placeMaps}
            onChange={(e) => setPlaceMaps(e.target.value)}
            placeholder="Link Google Maps"
            className="h-11 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!placeName.trim()) return;
              setCuratedPlaces((prev) => [
                ...prev,
                {
                  id: `cp_${Date.now()}`,
                  name: placeName.trim(),
                  category: placeCat,
                  price_range: placePrice.trim() || null,
                  agency_tip: placeTip.trim() || null,
                  maps_url: placeMaps.trim() || null,
                },
              ]);
              setPlaceName("");
              setPlacePrice("");
              setPlaceTip("");
              setPlaceMaps("");
            }}
            className="h-11 min-h-11 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Ponto</span>
          </Button>
        </div>
        {curatedPlaces.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {curatedPlaces.map((cp, idx) => (
              <div key={cp.id || idx} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-foreground block">
                    {cp.name} ({cp.category})
                  </span>
                  {cp.agency_tip && <span className="text-muted-foreground">{cp.agency_tip}</span>}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCuratedPlaces((prev) => prev.filter((_, i) => i !== idx))}
                  className="h-11 min-h-11 px-2 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6. Contatos Locais, Guias e Emergência */}
      <div className="space-y-3 pt-4 border-t border-border/50">
        <Label className="text-xs font-bold text-foreground flex items-center gap-2">
          <PhoneCall className="size-4 text-primary" />
          <span>6. Guias, Receptivo e Contatos de Emergência ({localContacts.length})</span>
        </Label>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <select
            value={contactRole}
            onChange={(e) => setContactRole(e.target.value)}
            className="h-11 px-3 rounded-md border border-input bg-background text-xs"
          >
            <option value="Guia na Cidade">Guia na Cidade</option>
            <option value="Motorista/Receptivo">Motorista / Receptivo</option>
            <option value="Hotel">Hotel</option>
            <option value="Seguro 24h">Seguro 24h</option>
            <option value="Plantão Agência">Plantão Agência</option>
            <option value="Consulado/Emergência Local">Consulado / Emergência Local</option>
          </select>
          <Input
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Nome do contato / empresa"
            className="h-11 text-xs"
          />
          <Input
            value={contactWhatsapp}
            onChange={(e) => {
              setContactWhatsapp(e.target.value);
              setContactPhone(e.target.value);
            }}
            placeholder="Telefone / WhatsApp com DDI"
            className="h-11 text-xs font-mono"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!contactName.trim()) return;
              setLocalContacts((prev) => [
                ...prev,
                {
                  id: `lc_${Date.now()}`,
                  role: contactRole,
                  name: contactName.trim(),
                  phone: contactPhone.trim() || null,
                  whatsapp: contactWhatsapp.trim() || null,
                },
              ]);
              setContactName("");
              setContactPhone("");
              setContactWhatsapp("");
            }}
            className="h-11 min-h-11 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Contato</span>
          </Button>
        </div>
        {localContacts.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {localContacts.map((lc, idx) => (
              <div key={lc.id || idx} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-foreground block">{lc.name}</span>
                  <span className="text-muted-foreground">
                    {lc.role} · {lc.whatsapp || lc.phone || "-"}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setLocalContacts((prev) => prev.filter((_, i) => i !== idx))}
                  className="h-11 min-h-11 px-2 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 7. Etapas Personalizadas & Cronômetro do Portal */}
      <div className="space-y-3 pt-4 border-t border-border/50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-xs font-bold text-foreground flex items-center gap-2">
            <ClipboardCheck className="size-4 text-primary" />
            <span>7. Etapas da Viagem & Tema do Cronômetro ({customSteps.length})</span>
          </Label>
          <select
            value={countdownTheme}
            onChange={(e) => setCountdownTheme(e.target.value as "classic" | "minimal" | "highlight")}
            className="h-11 px-3 rounded-md border border-input bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Tema do cronômetro"
          >
            <option value="classic">Cronômetro: Clássico</option>
            <option value="minimal">Cronômetro: Minimal</option>
            <option value="highlight">Cronômetro: Destaque</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <Input
            value={stepTitle}
            onChange={(e) => setStepTitle(e.target.value)}
            placeholder="Ex: Enviar cópia do passaporte"
            className="h-11 text-xs sm:col-span-2"
          />
          <Input
            type="date"
            value={stepDueDate}
            onChange={(e) => setStepDueDate(e.target.value)}
            className="h-11 text-xs font-mono"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!stepTitle.trim()) return;
              setCustomSteps((prev) => [
                ...prev,
                {
                  id: `cs_${Date.now()}`,
                  title: stepTitle.trim(),
                  due_date: stepDueDate || null,
                  status: "pending",
                  notes: stepNotes.trim() || null,
                },
              ]);
              setStepTitle("");
              setStepDueDate("");
              setStepNotes("");
            }}
            className="h-11 min-h-11 text-xs font-semibold gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus className="size-4" />
            <span>Adicionar Etapa</span>
          </Button>
        </div>

        <Input
          value={stepNotes}
          onChange={(e) => setStepNotes(e.target.value)}
          placeholder="Instrução curta opcional para esta etapa..."
          className="h-11 text-xs"
        />

        {customSteps.length > 0 && (
          <div className="space-y-2 text-xs">
            {customSteps.map((cs, idx) => (
              <div
                key={cs.id || idx}
                className="p-3 rounded-lg bg-muted/30 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-1">
                  <span className="font-bold text-foreground block">{cs.title}</span>
                  <span className="text-muted-foreground">
                    {cs.due_date ? `Prazo: ${cs.due_date}` : "Sem prazo"}
                    {cs.notes ? ` · ${cs.notes}` : ""}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={cs.status || "pending"}
                    onChange={(e) =>
                      setCustomSteps((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, status: e.target.value } : item)),
                      )
                    }
                    className="h-11 px-2 rounded-md border border-input bg-background text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="pending">Pendente</option>
                    <option value="in_progress">Em andamento</option>
                    <option value="done">Concluída</option>
                  </select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCustomSteps((prev) => prev.filter((_, i) => i !== idx))}
                    className="h-11 min-h-11 px-2 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
