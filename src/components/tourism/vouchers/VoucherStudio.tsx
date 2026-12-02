import { Button } from "@/components/ui/button";
/**
 * VoucherStudio — editor visual de vouchers com StudioFrame
 * Sprint 3: Refatoração do componente monolítico de vouchers
 *
 * Props:
 *   - voucher: Voucher (existente ou draft inicial)
 *   - agency: dados da agência
 *   - onSave: callback que recebe o draft para persistir
 *   - onCancel: volta para lista
 *   - isEdit: modo edição vs. criação
 */
import { useState, useRef } from "react";
import { ArrowLeft, Download, Plane, Hotel, Bus, User, Phone, Umbrella, ChevronDown, ChevronRight, Instagram, Upload, Save, Eye, SlidersHorizontal, Calendar } from "lucide-react";
import { toast } from "sonner";
import { exportElementAsPdf, exportElementAsImage } from "@/lib/pdf-export";
import { type Voucher, type VoucherFlight, type VoucherAccommodation, type VoucherTransfer } from "@/services/vouchers";
import { StudioFrame, type CanvasFormat } from "@/components/tourism/studio/studio-frame";
import TemplateVoucherEmbarqueA4 from "./templates/TemplateVoucherEmbarqueA4";
import TemplateVoucherStory from "./templates/TemplateVoucherStory";
import { DocumentExportMenu } from "@/components/documents/DocumentExportMenu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAgency } from "@/lib/agency-context";
import { FormInput as Input } from "@/components/ui/input";
import { FormTextarea as Textarea } from "@/components/ui/textarea";
import { SupplierAutocomplete, type SupplierOption } from "@/components/suppliers/SupplierAutocomplete";

// ─── Types ────────────────────────────────────────────────────────────────────

type CanvasMode = "a4-portrait" | "story-916" | "whatsapp";
type TabId =
  | "passengers"
  | "flights"
  | "accommodation"
  | "transfers"
  | "itinerary"
  | "emergency"
  | "observations";

interface Props {
  draft: Partial<Voucher>;
  setDraft: React.Dispatch<React.SetStateAction<Partial<Voucher>>>;
  agency: { name: string; slug: string; logo_url?: string | null; brand_color?: string };
  onSave: () => void;
  saving: boolean;
  onCancel: () => void;
  onUploadPdf: (file: File) => void;
  onPdfGenerated?: (blob: Blob) => Promise<void>;
  isEdit: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SMALL =
  "w-full h-11 min-h-11 px-3 rounded-lg border border-border/50 bg-surface-alt/50 text-xs outline-none transition-colors motion-reduce:transition-none focus:bg-surface focus:border-border-strong";

function Lbl({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="ds-label-caps font-semibold text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function AccordionSection({
  id,
  label,
  icon,
  count,
  openId,
  setOpenId,
  children,
}: {
  id: TabId;
  label: string;
  icon: React.ReactNode;
  count?: number;
  openId: TabId | null;
  setOpenId: (v: TabId | null) => void;
  children: React.ReactNode;
}) {
  const open = openId === id;
  return (
    <div className="rounded-lg border border-border bg-surface">
      <Button
        variant="ghost"
        type="button"
        onClick={() => setOpenId(open ? null : id)}
        className="flex w-full min-h-11 items-center gap-2 px-3 py-3 text-xs font-semibold hover:bg-surface-alt transition-colors shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
        )}
        {icon}
        {label}
        {count !== undefined && (
          <span className="ml-1 rounded-full bg-surface-alt px-2 py-1 text-xs font-mono text-muted-foreground">
            {count}
          </span>
        )}
      </Button>
      {open && <div className="border-t border-border px-3 pb-3 pt-3 space-y-2">{children}</div>}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function VoucherStudio({
  draft,
  setDraft,
  agency,
  onSave,
  saving,
  onCancel,
  onUploadPdf,
  onPdfGenerated,
  isEdit,
}: Props) {
  const [mode, setMode] = useState<CanvasMode>("a4-portrait");
  const [openSection, setOpenSection] = useState<TabId | null>("passengers");
  const [exporting, setExporting] = useState(false);
  const [storySheetOpen, setStorySheetOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { brandKit, companyProfile } = useAgency();

  const renderSidebarContent = () => (
    <>
      {draft.source_type === "operator_pdf" && (
        <div className="rounded-lg border border-warning/30 bg-warning/50 p-3 ds-meta text-warning-strong leading-normal space-y-1">
          <span className="font-semibold block">Leitura de Documento e Modo de Contingência</span>
          <p>
            O comprovante da operadora foi anexado com sucesso. Caso o leitor digital de documentos
            não tenha preenchido automaticamente todos os detalhes de voos ou hospedagens por
            oscilações na conexão, você poderá complementar os campos manualmente utilizando os
            botões abaixo.
          </p>
        </div>
      )}

      {/* Header fields */}
      <div className="rounded-lg border border-border bg-surface p-3 grid grid-cols-1 gap-2">
        <Lbl label="Destino">
          <Input
            className={SMALL}
            value={draft.destination ?? ""}
            onChange={(e) => upd("destination", e.target.value)}
            placeholder="Lisboa, Portugal"
          />
        </Lbl>
        <Lbl label="Localizador">
          <Input
            className={SMALL}
            value={draft.general_locator ?? ""}
            onChange={(e) => upd("general_locator", e.target.value)}
            placeholder="PNR / Código"
          />
        </Lbl>
      </div>

      {/* Passengers */}
      <AccordionSection
        id="passengers"
        label="Passageiros"
        icon={<User className="h-3.5 w-3.5 text-muted-foreground" />}
        count={passengers.length}
        openId={openSection}
        setOpenId={setOpenSection}
      >
        {passengers.map((p: any, i: number) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-card border border-border p-3"
          >
            <Lbl label="Nome">
              <Input
                className={SMALL}
                value={p.name}
                onChange={(e) => {
                  const arr = [...passengers];
                  arr[i] = { ...p, name: e.target.value };
                  upd("passengers", arr);
                }}
              />
            </Lbl>
            <Lbl label="Documento">
              <Input
                className={SMALL}
                value={p.document ?? ""}
                onChange={(e) => {
                  const arr = [...passengers];
                  arr[i] = { ...p, document: e.target.value };
                  upd("passengers", arr);
                }}
              />
            </Lbl>
            <Lbl label="Assento">
              <Input
                className={SMALL}
                value={p.seat ?? ""}
                onChange={(e) => {
                  const arr = [...passengers];
                  arr[i] = { ...p, seat: e.target.value };
                  upd("passengers", arr);
                }}
              />
            </Lbl>
            <div className="flex items-end">
              <Button
                type="button"
                onClick={() =>
                  upd(
                    "passengers",
                    passengers.filter((_: any, x: number) => x !== i),
                  )
                }
                className="text-xs text-danger hover:underline"
              >
                Remover
              </Button>
            </div>
          </div>
        ))}
        <Button
          type="button"
          onClick={() => upd("passengers", [...passengers, { name: "", document: "", seat: "" }])}
          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-border py-2 text-xs text-muted-foreground hover:bg-surface-alt"
        >
          + Passageiro
        </Button>
      </AccordionSection>

      {/* Flights */}
      <AccordionSection
        id="flights"
        label="Voos"
        icon={<Plane className="h-3.5 w-3.5 text-muted-foreground" />}
        count={flights.length}
        openId={openSection}
        setOpenId={setOpenSection}
      >
        {flights.map((f: any, i: number) => (
          <div key={i} className="space-y-2 rounded-xl border border-border p-2">
            <div className="flex flex-col gap-2">
              <div className="col-span-1">
                <Lbl label="Buscar Cia Aérea no Catálogo">
                  <SupplierAutocomplete
                    agencyId={draft.agency_id ?? ""}
                    value={null}
                    onChange={(s: SupplierOption | null) => {
                      if (!s) return;
                      const arr = [...flights];
                      arr[i] = {
                        ...f,
                        airline: s.name,
                      };
                      upd("flights", arr);
                    }}
                    filterKind="airline"
                    placeholder="Buscar cia aérea cadastrada..."
                  />
                </Lbl>
              </div>
              <Lbl label="Cia Aérea">
                <Input
                  className={SMALL}
                  value={f.airline}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, airline: e.target.value };
                    upd("flights", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Voo Nº">
                <Input
                  className={SMALL}
                  value={f.flight_number}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, flight_number: e.target.value };
                    upd("flights", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Origem">
                <Input
                  className={SMALL}
                  value={f.origin}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, origin: e.target.value };
                    upd("flights", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Destino">
                <Input
                  className={SMALL}
                  value={f.destination}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, destination: e.target.value };
                    upd("flights", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Data">
                <Input
                  className={SMALL}
                  type="date"
                  value={f.date}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, date: e.target.value };
                    upd("flights", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Saída">
                <Input
                  className={SMALL}
                  value={f.departure_time}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, departure_time: e.target.value };
                    upd("flights", arr);
                  }}
                  placeholder="08:30"
                />
              </Lbl>
              <Lbl label="Chegada">
                <Input
                  className={SMALL}
                  value={f.arrival_time}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, arrival_time: e.target.value };
                    upd("flights", arr);
                  }}
                  placeholder="14:45"
                />
              </Lbl>
              <Lbl label="Classe">
                <Input
                  className={SMALL}
                  value={f.class}
                  onChange={(e) => {
                    const arr = [...flights];
                    arr[i] = { ...f, class: e.target.value };
                    upd("flights", arr);
                  }}
                  placeholder="Economy"
                />
              </Lbl>
            </div>
            <Button
              type="button"
              onClick={() =>
                upd(
                  "flights",
                  flights.filter((_: any, x: number) => x !== i),
                )
              }
              className="ds-meta text-danger hover:underline"
            >
              Remover voo
            </Button>
          </div>
        ))}
        <Button
          type="button"
          onClick={() =>
            upd("flights", [
              ...flights,
              {
                locator: "",
                airline: "",
                flight_number: "",
                origin: "",
                destination: "",
                date: "",
                departure_time: "",
                arrival_time: "",
                class: "Economy",
                baggage: "23kg",
              },
            ])
          }
          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-border py-2 text-xs text-muted-foreground hover:bg-surface-alt"
        >
          + Voo
        </Button>
      </AccordionSection>

      {/* Accommodation */}
      <AccordionSection
        id="accommodation"
        label="Hospedagem"
        icon={<Hotel className="h-3.5 w-3.5 text-muted-foreground" />}
        count={accommodation.length}
        openId={openSection}
        setOpenId={setOpenSection}
      >
        {accommodation.map((a: any, i: number) => (
          <div key={i} className="space-y-2 rounded-xl border border-border p-2">
            <div className="flex flex-col gap-2">
              <div className="col-span-1">
                <Lbl label="Buscar Hotel no Catálogo da Agência">
                  <SupplierAutocomplete
                    agencyId={draft.agency_id ?? ""}
                    value={null}
                    onChange={(s: SupplierOption | null) => {
                      if (!s) return;
                      const arr = [...accommodation];
                      arr[i] = {
                        ...a,
                        name: s.name,
                        city: s.city ?? a.city,
                        phone: s.phone ?? a.phone,
                      };
                      upd("accommodation", arr);
                    }}
                    filterKind="hotel"
                    placeholder="Buscar hotel cadastrado..."
                  />
                </Lbl>
              </div>
              <Lbl label="Hotel">
                <Input
                  className={SMALL}
                  value={a.name}
                  onChange={(e) => {
                    const arr = [...accommodation];
                    arr[i] = { ...a, name: e.target.value };
                    upd("accommodation", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Cidade">
                <Input
                  className={SMALL}
                  value={a.city}
                  onChange={(e) => {
                    const arr = [...accommodation];
                    arr[i] = { ...a, city: e.target.value };
                    upd("accommodation", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Check-in">
                <Input
                  className={SMALL}
                  type="date"
                  value={a.checkin}
                  onChange={(e) => {
                    const arr = [...accommodation];
                    arr[i] = { ...a, checkin: e.target.value };
                    upd("accommodation", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Check-out">
                <Input
                  className={SMALL}
                  type="date"
                  value={a.checkout}
                  onChange={(e) => {
                    const arr = [...accommodation];
                    arr[i] = { ...a, checkout: e.target.value };
                    upd("accommodation", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Quarto">
                <Input
                  className={SMALL}
                  value={a.room_type}
                  onChange={(e) => {
                    const arr = [...accommodation];
                    arr[i] = { ...a, room_type: e.target.value };
                    upd("accommodation", arr);
                  }}
                  placeholder="Duplo"
                />
              </Lbl>
              <Lbl label="Localizador">
                <Input
                  className={SMALL}
                  value={a.confirmation}
                  onChange={(e) => {
                    const arr = [...accommodation];
                    arr[i] = { ...a, confirmation: e.target.value };
                    upd("accommodation", arr);
                  }}
                />
              </Lbl>
            </div>
            <Button
              type="button"
              onClick={() =>
                upd(
                  "accommodation",
                  accommodation.filter((_: any, x: number) => x !== i),
                )
              }
              className="ds-meta text-danger hover:underline"
            >
              Remover hotel
            </Button>
          </div>
        ))}
        <Button
          type="button"
          onClick={() =>
            upd("accommodation", [
              ...accommodation,
              {
                name: "",
                city: "",
                address: "",
                phone: "",
                checkin: "",
                checkout: "",
                room_type: "",
                meal_plan: "",
                confirmation: "",
              },
            ])
          }
          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-border py-2 text-xs text-muted-foreground hover:bg-surface-alt"
        >
          + Hospedagem
        </Button>
      </AccordionSection>

      {/* Transfers */}
      <AccordionSection
        id="transfers"
        label="Transfers"
        icon={<Bus className="h-3.5 w-3.5 text-muted-foreground" />}
        count={transfers.length}
        openId={openSection}
        setOpenId={setOpenSection}
      >
        {transfers.map((t: any, i: number) => (
          <div key={i} className="space-y-2 rounded-xl border border-border p-2">
            <div className="flex flex-col gap-2">
              <div className="col-span-1">
                <Lbl label="Buscar Operadora de Transfer">
                  <SupplierAutocomplete
                    agencyId={draft.agency_id ?? ""}
                    value={null}
                    onChange={(s: SupplierOption | null) => {
                      if (!s) return;
                      const arr = [...transfers];
                      arr[i] = {
                        ...t,
                        supplier: s.name,
                      };
                      upd("transfers", arr);
                    }}
                    filterKind="transport"
                    placeholder="Buscar transfer/operadora..."
                  />
                </Lbl>
              </div>
              <Lbl label="Tipo">
                <Input
                  className={SMALL}
                  value={t.type}
                  onChange={(e) => {
                    const arr = [...transfers];
                    arr[i] = { ...t, type: e.target.value };
                    upd("transfers", arr);
                  }}
                  placeholder="Aeroporto"
                />
              </Lbl>
              <Lbl label="Data">
                <Input
                  className={SMALL}
                  type="date"
                  value={t.date}
                  onChange={(e) => {
                    const arr = [...transfers];
                    arr[i] = { ...t, date: e.target.value };
                    upd("transfers", arr);
                  }}
                />
              </Lbl>
              <Lbl label="De">
                <Input
                  className={SMALL}
                  value={t.origin}
                  onChange={(e) => {
                    const arr = [...transfers];
                    arr[i] = { ...t, origin: e.target.value };
                    upd("transfers", arr);
                  }}
                />
              </Lbl>
              <Lbl label="Para">
                <Input
                  className={SMALL}
                  value={t.destination}
                  onChange={(e) => {
                    const arr = [...transfers];
                    arr[i] = { ...t, destination: e.target.value };
                    upd("transfers", arr);
                  }}
                />
              </Lbl>
            </div>
            <Button
              type="button"
              onClick={() =>
                upd(
                  "transfers",
                  transfers.filter((_: any, x: number) => x !== i),
                )
              }
              className="ds-meta text-danger hover:underline"
            >
              Remover transfer
            </Button>
          </div>
        ))}
        <Button
          type="button"
          onClick={() =>
            upd("transfers", [
              ...transfers,
              {
                type: "Aeroporto ↔ Hotel",
                date: "",
                origin: "",
                destination: "",
                vehicle: "",
                supplier: "",
                confirmation: "",
              },
            ])
          }
          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-border py-2 text-xs text-muted-foreground hover:bg-surface-alt"
        >
          + Transfer
        </Button>
      </AccordionSection>

      {/* Itinerary */}
      <AccordionSection
        id="itinerary"
        label="Roteiro Dia a Dia"
        icon={<Calendar className="h-3.5 w-3.5 text-muted-foreground" />}
        count={itinerary.length}
        openId={openSection}
        setOpenId={setOpenSection}
      >
        {itinerary.map((day: any, i: number) => (
          <div key={i} className="space-y-2 rounded-xl border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">Dia {day.day_number || i + 1}</span>
              <Button
                type="button"
                variant="ghost"
                onClick={() =>
                  upd(
                    "itinerary",
                    itinerary.filter((_: any, x: number) => x !== i).map((d: any, idx: number) => ({ ...d, day_number: idx + 1 })),
                  )
                }
                className="ds-meta text-danger hover:underline min-h-11"
              >
                Remover dia
              </Button>
            </div>
            <Lbl label="Título do Dia">
              <Input
                className={SMALL}
                value={day.title ?? ""}
                onChange={(e) => {
                  const arr = [...itinerary];
                  arr[i] = { ...day, title: e.target.value };
                  upd("itinerary", arr);
                }}
                placeholder="Chegada e City Tour"
              />
            </Lbl>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Lbl label="Cidade">
                <Input
                  className={SMALL}
                  value={day.city ?? day.location ?? ""}
                  onChange={(e) => {
                    const arr = [...itinerary];
                    arr[i] = { ...day, city: e.target.value, location: e.target.value };
                    upd("itinerary", arr);
                  }}
                  placeholder="Lisboa"
                />
              </Lbl>
              <Lbl label="Hotel da Pernoite">
                <Input
                  className={SMALL}
                  value={day.hotel_name ?? ""}
                  onChange={(e) => {
                    const arr = [...itinerary];
                    arr[i] = { ...day, hotel_name: e.target.value };
                    upd("itinerary", arr);
                  }}
                  placeholder="Nome do Hotel"
                />
              </Lbl>
            </div>
            <Lbl label="Descrição">
              <Textarea
                rows={2}
                className="w-full rounded-lg border-border/60 bg-surface-alt/50 px-3 focus:border-border-strong resize-none text-xs"
                value={day.description ?? ""}
                onChange={(e) => {
                  const arr = [...itinerary];
                  arr[i] = { ...day, description: e.target.value };
                  upd("itinerary", arr);
                }}
                placeholder="Atividades, traslados e refeições do dia..."
              />
            </Lbl>
          </div>
        ))}
        <Button
          type="button"
          onClick={() =>
            upd("itinerary", [
              ...itinerary,
              { day_number: itinerary.length + 1, title: `Dia ${itinerary.length + 1}`, city: "", hotel_name: "", description: "" },
            ])
          }
          className="flex w-full min-h-11 items-center justify-center gap-1 rounded border border-dashed border-border py-2 text-xs text-muted-foreground hover:bg-surface-alt"
        >
          + Dia do Roteiro
        </Button>
      </AccordionSection>

      {/* Emergency */}
      <AccordionSection
        id="emergency"
        label="Emergência"
        icon={<Phone className="h-3.5 w-3.5 text-muted-foreground" />}
        count={emergency.length}
        openId={openSection}
        setOpenId={setOpenSection}
      >
        {emergency.map((c: any, i: number) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-card border border-border p-3"
          >
            <Lbl label="Nome">
              <Input
                className={SMALL}
                value={c.name}
                onChange={(e) => {
                  const arr = [...emergency];
                  arr[i] = { ...c, name: e.target.value };
                  upd("emergency_contacts", arr);
                }}
              />
            </Lbl>
            <Lbl label="Telefone">
              <Input
                className={SMALL}
                value={c.phone}
                onChange={(e) => {
                  const arr = [...emergency];
                  arr[i] = { ...c, phone: e.target.value };
                  upd("emergency_contacts", arr);
                }}
              />
            </Lbl>
            <Lbl label="Função">
              <Input
                className={SMALL}
                value={c.role}
                onChange={(e) => {
                  const arr = [...emergency];
                  arr[i] = { ...c, role: e.target.value };
                  upd("emergency_contacts", arr);
                }}
                placeholder="Guia"
              />
            </Lbl>
            <div className="flex items-end">
              <Button
                type="button"
                onClick={() =>
                  upd(
                    "emergency_contacts",
                    emergency.filter((_: any, x: number) => x !== i),
                  )
                }
                className="ds-meta text-danger hover:underline"
              >
                Remover
              </Button>
            </div>
          </div>
        ))}
        <Button
          type="button"
          onClick={() =>
            upd("emergency_contacts", [...emergency, { name: "", phone: "", role: "" }])
          }
          className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-border py-2 text-xs text-muted-foreground hover:bg-surface-alt"
        >
          + Contato
        </Button>
      </AccordionSection>

      {/* Observations */}
      <AccordionSection
        id="observations"
        label="Observações"
        icon={<Umbrella className="h-3.5 w-3.5 text-muted-foreground" />}
        openId={openSection}
        setOpenId={setOpenSection}
      >
        <Textarea
          rows={4}
          className="w-full rounded-lg border-border/60 bg-surface-alt/50 px-3 focus:border-border-strong resize-none"
          value={draft.observations ?? ""}
          onChange={(e) => upd("observations", e.target.value)}
          placeholder="Informações adicionais para o passageiro…"
        />
      </AccordionSection>
    </>
  );

  const flights = draft.flights ?? [];
  const accommodation = draft.accommodation ?? [];
  const transfers = draft.transfers ?? [];
  const passengers = draft.passengers ?? [];
  const itinerary = (draft as any).itinerary ?? [];
  const emergency = draft.emergency_contacts ?? [];

  function upd<K extends keyof Voucher>(key: K, value: any) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  // ── WhatsApp Text Generator ──────────────────────────────────────────────
  function generateWhatsAppText(): string {
    let text = `*RESUMO DE EMBARQUE - ${draft.destination || "Sua Viagem"}*\n\n`;

    if (draft.general_locator) {
      text += `*Localizador Geral:* \`${draft.general_locator}\`\n\n`;
    }

    if (passengers.length > 0) {
      text += `*Passageiros:*\n`;
      passengers.forEach((p: any) => {
        text += `- ${p.name}${p.document ? ` (Doc: ${p.document})` : ""}${p.seat ? ` - Assento: ${p.seat}` : ""}\n`;
      });
      text += `\n`;
    }

    if (flights.length > 0) {
      text += `*Voos Confirmados:*\n`;
      flights.forEach((f: any, idx: number) => {
        text += `*Voo ${idx + 1}:* ${f.airline} ${f.flight_number || ""}\n`;
        text += `${f.origin} -> ${f.destination}\n`;
        text += `Data: ${f.date || "A confirmar"} | Saída: ${f.departure_time || "--:--"} | Chegada: ${f.arrival_time || "--:--"}\n`;
        if (f.locator) text += `Localizador: \`${f.locator}\`\n`;
        if (f.class) text += `Classe: ${f.class}\n`;
        text += `\n`;
      });
    }

    if (accommodation.length > 0) {
      text += `*Hospedagem:*\n`;
      accommodation.forEach((h: any, idx: number) => {
        text += `*Hotel ${idx + 1}:* ${h.name}\n`;
        if (h.city) text += `Cidade: ${h.city}\n`;
        text += `Check-in: ${h.checkin || "A confirmar"} | Check-out: ${h.checkout || "A confirmar"}\n`;
        if (h.room_type) text += `Quarto: ${h.room_type}\n`;
        if (h.meal_plan) text += `Regime: ${h.meal_plan}\n`;
        if (h.confirmation) text += `Confirmação: \`${h.confirmation}\`\n`;
        text += `\n`;
      });
    }

    if (transfers.length > 0) {
      text += `*Transfers:*\n`;
      transfers.forEach((t: any) => {
        text += `- ${t.type || "Transfer"}: ${t.origin || "Origem"} -> ${t.destination || "Destino"}\n`;
        if (t.date) text += `  Data: ${t.date}\n`;
        if (t.vehicle) text += `  Veículo: ${t.vehicle}\n`;
        if (t.supplier) text += `  Operadora: ${t.supplier}\n`;
        if (t.confirmation) text += `  Confirmação: \`${t.confirmation}\`\n`;
        text += `\n`;
      });
    }

    if (emergency.length > 0) {
      text += `*Contatos de Emergência:*\n`;
      emergency.forEach((c: any) => {
        text += `- ${c.name} (${c.role || "Suporte"}): ${c.phone}\n`;
      });
      text += `\n`;
    }

    if (itinerary.length > 0) {
      text += `*Roteiro Dia a Dia:*\n`;
      itinerary.forEach((d: any, idx: number) => {
        text += `*Dia ${d.day_number || idx + 1}:* ${d.title || ""}${d.city ? ` (${d.city})` : ""}\n`;
        if (d.description) text += `${d.description}\n`;
        if (d.hotel_name) text += `Pernoite: ${d.hotel_name}\n`;
      });
      text += `\n`;
    }

    if (draft.observations) {
      text += `*Observações Importantes:*\n${draft.observations}\n\n`;
    }

    text += `*Desejamos uma excelente viagem!*\n\nPlanejado com cuidado por *${agency.name}*`;
    return text;
  }

  // ── Export A4 PDF ──────────────────────────────────────────────────────────
  async function exportA4Pdf() {
    setExporting(true);
    try {
      await exportElementAsPdf("voucher-canvas", `voucher-${draft.destination ?? "viagem"}.pdf`);
      toast.success("PDF exportado com sucesso!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao exportar PDF");
    } finally {
      setExporting(false);
    }
  }

  // ── Export Story PNG ───────────────────────────────────────────────────────
  async function exportStoryPng() {
    setExporting(true);
    try {
      const targetId = document.getElementById("story-canvas") ? "story-canvas" : "story-preview-canvas";
      await exportElementAsImage(targetId, `story-${draft.destination ?? "viagem"}.png`);
      toast.success("Story exportado com sucesso!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao gerar Story");
    } finally {
      setExporting(false);
    }
  }

  // ─── Voucher as full prop for templates ────────────────────────────────────
  const voucherForTemplate: Voucher = {
    id: draft.id ?? "",
    trip_id: draft.trip_id ?? "",
    agency_id: draft.agency_id ?? "",
    source_type: draft.source_type ?? "manual",
    source_file_url: null,
    destination: draft.destination ?? null,
    general_locator: draft.general_locator ?? null,
    observations: draft.observations ?? null,
    cover_image_url: null,
    template: draft.template ?? "navy",
    passengers,
    flights,
    accommodation,
    transfers,
    tours: draft.tours ?? [],
    itinerary,
    insurance: draft.insurance ?? {},
    emergency_contacts: emergency,
    pdf_url: null,
    generated_at: null,
    created_at: new Date().toISOString(),
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      {/* ── Toolbar ──────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="iconSm"
            onClick={onCancel}
            className="size-11 min-h-11 sm:size-9 sm:min-h-9 rounded-lg border-border/70 p-0 text-muted-foreground hover:text-foreground hover:bg-surface-alt transition-colors"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="text-sm font-semibold">
              {isEdit ? "Editar Voucher" : "Novo Voucher"}
            </div>
            <div className="ds-meta text-muted-foreground">
              {draft.destination ?? "Sem destino"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Mobile/Tablet config panel toggle */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSidebarOpen(true)}
            className="xl:hidden flex h-11 min-h-11 sm:h-9 sm:min-h-9 items-center gap-2 rounded-lg border border-border/70 px-3 text-xs font-medium hover:bg-surface-alt transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Campos</span>
          </Button>
          {/* Format toggle */}
          <div className="flex rounded-lg border border-border/70 overflow-hidden bg-muted/20 p-1 gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMode("a4-portrait")}
              className={`h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mode === "a4-portrait" ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "hover:bg-surface-alt"}`}
            >
              A4
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMode("story-916")}
              className={`h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mode === "story-916" ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "hover:bg-surface-alt"}`}
            >
              Story 9:16
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMode("whatsapp")}
              className={`h-11 min-h-11 sm:h-8 sm:min-h-8 px-3 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mode === "whatsapp" ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "hover:bg-surface-alt"}`}
            >
              WhatsApp
            </Button>
          </div>

          {/* Upload PDF */}
          <label className="flex h-11 min-h-11 sm:h-9 sm:min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-brand/50 bg-brand/5 px-3 text-xs font-semibold text-brand hover:bg-brand/10 transition-colors">
            <Upload className="h-3.5 w-3.5" />
            OCR IA
            <Input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && onUploadPdf(e.target.files[0])}
            />
          </label>

          {/* Export */}
          {mode === "a4-portrait" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={exportA4Pdf}
              disabled={exporting}
              className="flex h-11 min-h-11 sm:h-9 sm:min-h-9 items-center gap-2 rounded-lg border border-border/70 px-3 text-xs font-medium hover:bg-surface-alt transition-colors disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? "Exportando…" : "PDF A4"}
            </Button>
          )}
          {mode === "story-916" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStorySheetOpen(true)}
              className="flex h-11 min-h-11 sm:h-9 sm:min-h-9 items-center gap-2 rounded-lg border border-border/70 px-3 text-xs font-medium hover:bg-surface-alt transition-colors"
            >
              <Instagram className="h-3.5 w-3.5" />
              Story
            </Button>
          )}

          {mode !== "whatsapp" && (
            <DocumentExportMenu
              filenameBase={`voucher-${draft.destination || draft.general_locator || "viagem"}`}
              title={draft.destination ? `Voucher — ${draft.destination}` : "Voucher de Embarque"}
              subtitle={draft.general_locator ? `Localizador: ${draft.general_locator}` : undefined}
              agencyName={agency.name}
              agencyLogoUrl={brandKit?.logo_url || agency.logo_url}
              elementId={mode === "story-916" ? "story-preview-canvas" : "voucher-canvas"}
              markdownContent={generateWhatsAppText()}
              pageFormat={mode === "story-916" ? "story-916" : "a4-portrait"}
              compact
            />
          )}

          <Button
            type="button"
            size="sm"
            onClick={onSave}
            disabled={saving}
            className="flex h-11 min-h-11 sm:h-9 sm:min-h-9 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Salvando…" : isEdit ? "Salvar" : "Criar Voucher"}
          </Button>
        </div>
      </div>

      {/* ── Body ─────────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Sidebar */}
        <div className="hidden xl:block w-72 shrink-0 border-r border-border bg-surface overflow-y-auto p-3 space-y-2">
          {renderSidebarContent()}
        </div>

        {/* Right: Canvas preview / WhatsApp Chat */}
        <div className="flex-1 min-w-0 overflow-auto bg-surface-alt/30 flex items-start justify-center py-8">
          {mode === "whatsapp" ? (
            <div className="w-full max-w-sm bg-muted/50 rounded-card border border-border/80 overflow-hidden flex flex-col h-144 font-sans">
              {/* WhatsApp Header */}
              <div className="bg-emerald-700 text-neutral-100 px-4 py-3 flex items-center gap-3 shrink-0">
                <div className="size-11 rounded-xl glass-dark overflow-hidden flex items-center justify-center shrink-0">
                  {agency.logo_url ? (
                    <img src={agency.logo_url} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    <span className="font-bold text-sm">{agency.name.substring(0, 2)}</span>
                  )}
                </div>
                <div>
                  <div className="font-bold text-xs">{agency.name}</div>
                  <div className="text-xs text-neutral-200">Online</div>
                </div>
              </div>

              {/* Chat area */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/30">
                <div className="w-11/12 bg-emerald-500/15 text-foreground rounded-lg p-3 ds-meta self-end ml-auto whitespace-pre-wrap font-mono relative leading-normal border border-emerald-500/30">
                  {generateWhatsAppText()}
                </div>
              </div>

              {/* Actions footer */}
              <div className="bg-card p-3 border-t border-border/80 flex gap-2 justify-end shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(generateWhatsAppText());
                    toast.success("Mensagem copiada!");
                  }}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg bg-surface border border-border/70 px-3 text-xs font-medium hover:bg-surface-alt flex items-center gap-2 transition-colors"
                >
                  Copiar Mensagem
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(generateWhatsAppText())}`;
                    window.open(url, "_blank");
                  }}
                  className="h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg bg-emerald-600 text-neutral-100 px-4 text-xs font-semibold hover:bg-emerald-700 flex items-center gap-2 transition-colors"
                >
                  Enviar
                </Button>
              </div>
            </div>
          ) : (
            <StudioFrame format={mode} zoomMode={0.72}>
              {mode === "a4-portrait" ? (
                <div id="voucher-canvas">
                  <TemplateVoucherEmbarqueA4
                    voucher={voucherForTemplate}
                    agency={agency}
                    brandKit={brandKit || undefined}
                    companyProfile={companyProfile || undefined}
                  />
                </div>
              ) : (
                <div id="story-preview-canvas" className="w-full h-full">
                  <TemplateVoucherStory
                    voucher={voucherForTemplate}
                    agency={agency}
                    brandKit={brandKit || undefined}
                  />
                </div>
              )}
            </StudioFrame>
          )}
        </div>
      </div>

      {/* ── Story Sheet ───────────────────────────────────────────────────────── */}
      <Sheet open={storySheetOpen} onOpenChange={setStorySheetOpen}>
        <SheetContent side="right" className="w-full max-w-md p-0 overflow-y-auto">
          <SheetHeader className="px-6 py-4 border-b border-border">
            <SheetTitle className="text-base font-semibold">Gerador de Story 9:16</SheetTitle>
            <p className="text-xs text-muted-foreground">
              Baixe em alta resolução para enviar ao cliente.
            </p>
          </SheetHeader>
          <div className="px-6 py-4 flex flex-col gap-4 items-center">
            {/* Story preview inside sheet */}
            <div
              id="story-canvas"
              className="relative overflow-hidden shrink-0 w-80 aspect-9/16"
            >
              <TemplateVoucherStory
                voucher={voucherForTemplate}
                agency={agency}
                brandKit={brandKit || undefined}
              />
            </div>
            <div className="flex gap-3 w-full">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStorySheetOpen(false)}
                className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg border border-border/70 text-xs font-medium hover:bg-surface-alt transition-colors"
              >
                Fechar
              </Button>
              <Button
                type="button"
                onClick={exportStoryPng}
                disabled={exporting}
                className="flex-1 h-11 min-h-11 sm:h-9 sm:min-h-9 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-60 flex items-center justify-center gap-2 hover:bg-primary/90 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                {exporting ? "Gerando…" : "Baixar 9:16 PNG"}
              </Button>
            </div>
          </div>
        </SheetContent>
        {/* ── Mobile Sidebar Config Sheet ────────────────────────────────────── */}
        <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
          <SheetContent
            side="left"
            className="w-full max-w-xs p-0 overflow-y-auto bg-surface animate-none"
          >
            <SheetHeader className="px-4 py-3 border-b border-border bg-surface-alt/10">
              <SheetTitle className="ds-label-caps tracking-wider">Campos do Voucher</SheetTitle>
            </SheetHeader>
            <div className="p-3 space-y-2">{renderSidebarContent()}</div>
          </SheetContent>
        </Sheet>
      </Sheet>
    </div>
  );
}
