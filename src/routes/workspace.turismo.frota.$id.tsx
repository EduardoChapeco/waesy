import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { ArrowLeft, Save, Undo, Redo, ListOrdered, Layers, Users, Bus, ShieldCheck, Ban, CheckCircle2, SlidersHorizontal, BookmarkPlus, Info, Copy, Eye, ZoomIn, ZoomOut } from "lucide-react";

import { PageHeader } from "@/components/commerce/page-header";
import { NativeBackButton } from "@/components/ui/native-back-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { MediaGalleryField } from "@/components/ui/media-gallery-field";
import type { ProposalMediaItem } from "@/lib/tourism/proposal-normalization";
import { cn } from "@/lib/utils";

import { ensureWorkspaceStoreSettings } from "@/lib/workspace-route-cache";
import { getVehicleLayout, updateVehicleLayout, duplicateVehicleLayout, generateDefaultBusSeatMap, type SeatCell, type SeatElementType, type SeatCategory } from "@/services/vehicle-layouts.functions";
import { listTravelSuppliers } from "@/services/travel-suppliers.functions";
import { FLEET_MODEL_PRESETS, generateFleetPresetSeatMap, STRUCTURAL_ELEMENT_LABELS, type FleetPresetId } from "@/lib/tourism/bus-seat-engine";
import { BusSeatMap2D } from "@/components/tourism/groups/bus-seat-map-2d";
import { NicheOperationalGuard } from "@/components/workspace/niche-operational-guard";

export const Route = createFileRoute("/workspace/turismo/frota/$id")({
 staleTime: 60_000,
 gcTime: 300_000,
 head: () => ({ meta: [{ title: "Editor de Assentos 2D | Frota | Workspace Waesy" }] }),
 loader: async ({ params, context }: { params: { id: string }; context: any }) => {
   try {
 const store = await ensureWorkspaceStoreSettings(context?.queryClient);
 const storeId = store?.id || "";
 const [layout, suppliers] = await Promise.all([
 storeId
 ? getVehicleLayout({ data: { store_id: storeId, layout_id: params.id } }).catch(() => null)
 : Promise.resolve(null),
 storeId ? listTravelSuppliers({ data: {} }).catch(() => []) : Promise.resolve([]),
 ]);
 return {
 store,
 layout,
 suppliers: Array.isArray(suppliers) ? suppliers : [],
 };
   } catch (err) {
     console.error("[loader:workspace.turismo.frota.$id] Unhandled loader error:", err);
     return { store: null, layout: null };
   }
 },
 component: () => (
   <NicheOperationalGuard
     targetNiche="tourism"
     toolTitle="Editor de Assentos 2D"
     toolDescription="O editor visual de poltronas e frota rodoviária é exclusivo para agências e fretadoras de turismo."
   >
     <VehicleLayoutEditorPage />
   </NicheOperationalGuard>
 ),
});

const TOOL_OPTIONS: Array<{
 type: SeatElementType;
 label: string;
 badgeColor: string;
}> = [
 { type: "seat", label: "Poltrona", badgeColor: "bg-primary text-primary-foreground" },
 { type: "aisle", label: "Corredor", badgeColor: "bg-muted text-muted-foreground" },
 { type: "wc", label: "Banheiro (WC)", badgeColor: "bg-muted text-warning-strong border border-border" },
 { type: "door", label: "Porta", badgeColor: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800" },
 { type: "driver", label: "Motorista", badgeColor: "bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800" },
 { type: "guide", label: "Guia", badgeColor: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200 border border-violet-200 dark:border-violet-800" },
 { type: "stairs", label: "Escada", badgeColor: "bg-muted text-foreground border border-border" },
 { type: "frigobar", label: "Frigobar", badgeColor: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200 border border-sky-200 dark:border-sky-800" },
 { type: "cafeteira", label: "Cafeteira", badgeColor: "bg-warning/15 text-warning-strong border border-warning/40" },
 { type: "vip_room", label: "Sala VIP", badgeColor: "bg-purple-100 text-purple-900 dark:bg-purple-950 dark:text-purple-200 border border-purple-200 dark:border-purple-800" },
 { type: "hall", label: "Hall Entrada", badgeColor: "bg-muted text-foreground border border-border" },
 { type: "geladeira", label: "Geladeira", badgeColor: "bg-cyan-100 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-800" },
 { type: "kitchen", label: "Copa", badgeColor: "bg-warning/15 text-warning-strong border border-warning/40" },
 { type: "empty", label: "Vazio", badgeColor: "bg-background text-muted-foreground border border-border" },
];

const CATEGORY_OPTIONS: Array<{
 key: SeatCategory;
 label: string;
 dotColor: string;
}> = [
 { key: "executivo", label: "Executivo", dotColor: "bg-primary" },
 { key: "semi_leito", label: "Semi-Leito", dotColor: "bg-emerald-500" },
 { key: "leito", label: "Leito", dotColor: "bg-indigo-500" },
 { key: "leito_cama", label: "Leito Cama", dotColor: "bg-warning" },
 { key: "convencional", label: "Convencional", dotColor: "bg-slate-500" },
];

function VehicleLayoutEditorPage() {
 const { store, layout, suppliers = [] } = (Route.useLoaderData as any)();
 const router = useRouter();
 const storeId = store?.id || "";

 const [name, setName] = useState(layout?.name || "");
 const [rows, setRows] = useState(layout?.rows || 12);
 const [cols, setCols] = useState(layout?.cols || 5);
 const [isDoubleDecker, setIsDoubleDecker] = useState<boolean>(layout?.is_double_decker || false);
 const [activeDeck, setActiveDeck] = useState<number>(1);
 const [activeTool, setActiveTool] = useState<SeatElementType>("seat");
 const [activeCategory, setActiveCategory] = useState<SeatCategory>("executivo");
 const [saving, setSaving] = useState(false);
 const [duplicating, setDuplicating] = useState(false);
 const [supplierId, setSupplierId] = useState<string>(layout?.supplier_id || "");
 const [supplierName, setSupplierName] = useState<string>(layout?.supplier_name || "");
 const [coachTheme, setCoachTheme] = useState<"modern_light" | "executive_dark" | "panoramic_vip">(
   layout?.coach_theme || "modern_light",
 );
 const [amenitiesSummary, setAmenitiesSummary] = useState<string[]>(
   Array.isArray(layout?.amenities_summary) ? layout.amenities_summary : ["Ar-condicionado", "Banheiro WC", "Tomada USB"],
 );
 const [coachPhotos, setCoachPhotos] = useState<ProposalMediaItem[]>(
   Array.isArray(layout?.coach_photos) ? layout.coach_photos : [],
 );
 const [canvasZoom, setCanvasZoom] = useState<number>(100);
 const [previewClientMode, setPreviewClientMode] = useState<boolean>(false);

 // Modal de edição detalhada de assento
 const [inspectMode, setInspectMode] = useState<boolean>(false);
 const [selectedSeat, setSelectedSeat] = useState<SeatCell | null>(null);
 const [seatLabel, setSeatLabel] = useState("");
 const [seatCategory, setSeatCategory] = useState<SeatCategory>("executivo");
 const [seatStatus, setSeatStatus] = useState<"available" | "blocked" | "accessible">("available");
 const [seatFeeReais, setSeatFeeReais] = useState<string>("");

 // Modal de presets
 const [presetModalOpen, setPresetModalOpen] = useState(false);

 // Mapa de assentos
 const [seatMap, setSeatMap] = useState<SeatCell[]>(layout?.seat_map || []);

 // Pilha de Histórico para Undo/Redo
 const [history, setHistory] = useState<SeatCell[][]>([layout?.seat_map || []]);
 const [historyIndex, setHistoryIndex] = useState(0);

 // Contagem de poltronas
 const totalSeats = useMemo(() => {
 return seatMap.filter((c) => c.type === "seat").length;
 }, [seatMap]);

 const deck1SeatsCount = useMemo(() => {
 return seatMap.filter((c) => c.type === "seat" && c.deck === 1).length;
 }, [seatMap]);

 const deck2SeatsCount = useMemo(() => {
 return seatMap.filter((c) => c.type === "seat" && c.deck === 2).length;
 }, [seatMap]);

 if (!layout) {
 return (
 <div className="p-8 text-center space-y-3">
 <p className="text-sm text-muted-foreground">Modelo de veículo não encontrado.</p>
 <Button asChild variant="outline">
 <Link to={"/workspace/turismo/frota" as any}>Voltar para a Frota</Link>
 </Button>
 </div>
 );
 }

 const pushHistory = (newMap: SeatCell[]) => {
 const updatedHistory = history.slice(0, historyIndex + 1);
 updatedHistory.push(newMap);
 setHistory(updatedHistory);
 setHistoryIndex(updatedHistory.length - 1);
 };

 const handleUndo = () => {
 if (historyIndex > 0) {
 const prev = history[historyIndex - 1];
 setSeatMap(prev);
 setHistoryIndex(historyIndex - 1);
 }
 };

 const handleRedo = () => {
 if (historyIndex < history.length - 1) {
 const next = history[historyIndex + 1];
 setSeatMap(next);
 setHistoryIndex(historyIndex + 1);
 }
 };

 // Clicar em uma célula do grid
 const handleCellClick = (r: number, c: number, e: React.MouseEvent) => {
 const existingIndex = seatMap.findIndex(
 (cell) => cell.r === r && cell.c === c && cell.deck === activeDeck
 );

 // Se pressionar Shift/Alt ou modo Inspecionar ativo em poltrona existente, abre detalhes
 if (existingIndex >= 0 && seatMap[existingIndex].type === "seat" && (inspectMode || e.shiftKey || e.altKey)) {
 const seat = seatMap[existingIndex];
 setSelectedSeat(seat);
 setSeatLabel(seat.label);
 setSeatCategory(seat.category || "executivo");
 setSeatStatus(seat.status || "available");
 setSeatFeeReais(typeof seat.fee_cents === "number" && seat.fee_cents > 0 ? (seat.fee_cents / 100).toFixed(2) : "");
 return;
 }

 let nextMap = [...seatMap];

 const resolveDefaultLabel = (tool: SeatElementType, currentLabel?: string) => {
 if (tool === "seat") return currentLabel && /^\d+/.test(currentLabel) ? currentLabel : String(totalSeats + 1).padStart(2, "0");
 if (tool === "aisle" || tool === "empty") return "";
 return STRUCTURAL_ELEMENT_LABELS[tool] || tool;
 };

 if (existingIndex >= 0) {
 const current = nextMap[existingIndex];

 if (current.type === activeTool && activeTool === "seat") {
 // Se clicar com a mesma ferramenta 'seat', cicla a categoria
 const catOrder: SeatCategory[] = ["executivo", "semi_leito", "leito", "leito_cama", "convencional"];
 const curIdx = catOrder.indexOf(current.category || "executivo");
 const nextCat = catOrder[(curIdx + 1) % catOrder.length];
 nextMap[existingIndex] = {
 ...current,
 category: nextCat,
 };
 } else {
 const newLabel = resolveDefaultLabel(activeTool, current.label);
 nextMap[existingIndex] = {
 r,
 c,
 type: activeTool,
 label: newLabel,
 deck: activeDeck,
 category: activeTool === "seat" ? activeCategory : undefined,
 status: activeTool === "seat" ? "available" : undefined,
 };
 }
 } else {
 const newLabel = resolveDefaultLabel(activeTool);
 nextMap.push({
 r,
 c,
 type: activeTool,
 label: newLabel,
 deck: activeDeck,
 category: activeTool === "seat" ? activeCategory : undefined,
 status: activeTool === "seat" ? "available" : undefined,
 });
 }

 setSeatMap(nextMap);
 pushHistory(nextMap);
 };

 // Salvar detalhes do assento selecionado
 const handleSaveSeatDetail = () => {
 if (!selectedSeat) return;

 const parsedFee = Number(String(seatFeeReais || "").replace(",", "."));
 const feeCents = Number.isFinite(parsedFee) && parsedFee > 0 ? Math.round(parsedFee * 100) : undefined;

 const nextMap = seatMap.map((cell) => {
 if (cell.r === selectedSeat.r && cell.c === selectedSeat.c && cell.deck === selectedSeat.deck) {
 return {
 ...cell,
 label: seatLabel.trim() || cell.label,
 category: seatCategory,
 status: seatStatus,
 fee_cents: feeCents,
 };
 }
 return cell;
 });

 setSeatMap(nextMap);
 pushHistory(nextMap);
 setSelectedSeat(null);
 toast.success(`Poltrona ${seatLabel} configurada!`);
 };

 // Renumeração Sequencial Automática ordenada fisicamente por (deck desc, r asc, c asc)
 const handleAutoRenumber = () => {
 const seatKeys = seatMap
 .filter((cell) => cell.type === "seat")
 .sort((a, b) => Number(b.deck || 1) - Number(a.deck || 1) || a.r - b.r || a.c - b.c);
 const numberByKey = new Map<string, string>();
 seatKeys.forEach((cell, idx) => {
 numberByKey.set(`${cell.deck || 1}:${cell.r}:${cell.c}`, String(idx + 1).padStart(2, "0"));
 });
 const nextMap = seatMap.map((cell) => {
 if (cell.type === "seat") {
 const key = `${cell.deck || 1}:${cell.r}:${cell.c}`;
 return { ...cell, label: numberByKey.get(key) || cell.label };
 }
 return cell;
 });

 setSeatMap(nextMap);
 pushHistory(nextMap);
 toast.success(`${seatKeys.length} poltronas renumeradas na ordem física do veículo!`);
 };

 // Aplicar Preset de Ônibus (10 modelos brasileiros fiéis)
 const handleApplyPreset = (presetId: FleetPresetId) => {
 const preset = generateFleetPresetSeatMap(presetId);
 setRows(preset.rows);
 setCols(preset.cols);
 setIsDoubleDecker(preset.is_double_decker);
 setSeatMap(preset.seat_map);
 setActiveDeck(preset.is_double_decker ? 2 : 1);
 pushHistory(preset.seat_map);
 setPresetModalOpen(false);
 toast.success(`Planta (${preset.total_capacity} poltronas) aplicada com sucesso!`);
 };

 // Duplicar Layout de Frota
 const handleDuplicate = async () => {
 try {
 setDuplicating(true);
 const cloned = await duplicateVehicleLayout({
 data: {
 store_id: storeId,
 layout_id: layout.id,
 new_name: `${name.trim() || "Mapa"} (Cópia)`,
 },
 });
 toast.success("Mapa duplicado com sucesso!");
 if (cloned?.id) {
 router.navigate({ to: "/workspace/turismo/frota/$id" as any, params: { id: cloned.id } as any });
 }
 } catch (err: any) {
 toast.error(err?.message || "Erro ao duplicar mapa");
 } finally {
 setDuplicating(false);
 }
 };

 // Salvar no Banco Supabase
 const handleSave = async () => {
 try {
 setSaving(true);
 await updateVehicleLayout({
 data: {
 store_id: storeId,
 layout_id: layout.id,
 name: name.trim(),
 rows,
 cols,
 is_double_decker: isDoubleDecker,
 supplier_id: supplierId || null,
 supplier_name: supplierName.trim() || null,
 coach_theme: coachTheme,
 amenities_summary: amenitiesSummary,
 coach_photos: coachPhotos,
 seat_map: seatMap,
 },
 });
 toast.success("Layout de frota salvo com sucesso no banco!");
 router.invalidate();
 } catch (err: any) {
 toast.error(err?.message || "Erro ao salvar layout");
 } finally {
 setSaving(false);
 }
 };

 return (
 <div className="w-full space-y-6 animate-in fade-in duration-200">
 {/* ── 1. Top Bar & Ações (Apple HIG Elevado) ── */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
 <div className="flex items-center gap-3">
 <NativeBackButton fallbackHref="/workspace/turismo/frota" />

 <div>
 <div className="flex items-center gap-2">
 <Input
 value={name}
 onChange={(e) => setName(e.target.value)}
 className="h-8 font-bold text-base sm:text-lg border-transparent hover:border-border focus:border-primary px-2 rounded-lg"
 />
 <Badge variant="outline" className="text-xs font-mono shrink-0">
 {totalSeats} assentos
 </Badge>
 {isDoubleDecker && (
 <Badge variant="secondary" className="text-xs font-semibold uppercase shrink-0">
 Double Decker (2 Pisos)
 </Badge>
 )}
 </div>
 <p className="text-xs text-muted-foreground px-2">
 {isDoubleDecker
 ? `Piso 1: ${deck1SeatsCount} assentos | Piso 2: ${deck2SeatsCount} assentos`
 : "Clique nas células para editar ou use Shift+Clique para propriedades avançadas."}
 </p>
 </div>
 </div>

 <div className="flex items-center gap-2">
 {/* Histórico */}
 <Button
 type="button"
 variant="outline"
 size="icon"
 onClick={handleUndo}
 disabled={historyIndex <= 0}
 className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer"
 title="Desfazer"
 >
 <Undo className="size-3.5" />
 </Button>
 <Button
 type="button"
 variant="outline"
 size="icon"
 onClick={handleRedo}
 disabled={historyIndex >= history.length - 1}
 className="size-11 min-h-11 min-w-11 rounded-lg cursor-pointer"
 title="Refazer"
 >
 <Redo className="size-3.5" />
 </Button>

 {/* Presets Rápidos */}
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={() => setPresetModalOpen(true)}
 className="h-11 min-h-11 px-3 rounded-lg text-xs gap-2 cursor-pointer"
 >
 <BookmarkPlus className="size-3.5 text-primary" /> Modelos Prontos
 </Button>

 {/* Renumerar */}
 <Button
 type="button"
 variant="outline"
 size="sm"
 onClick={handleAutoRenumber}
 className="h-11 min-h-11 px-3 rounded-lg text-xs gap-2 cursor-pointer"
 >
 <ListOrdered className="size-3.5 text-primary" /> Renumerar
 </Button>

 {/* Duplicar */}
 <Button
 type="button"
 variant="outline"
 size="sm"
 disabled={duplicating}
 onClick={handleDuplicate}
 className="h-11 min-h-11 px-3 rounded-lg text-xs gap-2 cursor-pointer"
 >
 <Copy className="size-3.5 text-primary" /> {duplicating ? "Copiando..." : "Duplicar"}
 </Button>

 {/* Prévia Cliente */}
 <Button
 type="button"
 variant={previewClientMode ? "default" : "outline"}
 size="sm"
 onClick={() => setPreviewClientMode((v) => !v)}
 className="h-11 min-h-11 px-3 rounded-lg text-xs gap-2 cursor-pointer"
 >
 <Eye className="size-3.5" /> {previewClientMode ? "Voltar ao Editor" : "Prévia Cliente"}
 </Button>

 {/* Salvar */}
 <Button
 type="button"
 onClick={handleSave}
 disabled={saving}
 className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2 cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
 >
 <Save className="size-4" /> {saving ? "Salvando..." : "Salvar Mapa"}
 </Button>
 </div>
 </div>

 {/* ── 2. Vínculo com Fornecedor & Personalização do Ônibus ── */}
 <div className="p-4 rounded-xl bg-card border border-border grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground block">Fornecedor / Transportadora</label>
 <select
 value={supplierId}
 onChange={(e) => {
 const id = e.target.value;
 setSupplierId(id);
 const found = (suppliers as any[]).find((s) => s.id === id);
 if (found) setSupplierName(found.name || found.company_name || "");
 }}
 className="w-full h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold"
 >
 <option value="">Selecionar fornecedor cadastrado...</option>
 {(suppliers as any[]).map((sup) => (
 <option key={sup.id} value={sup.id}>
 {sup.name || sup.company_name || sup.id}
 </option>
 ))}
 </select>
 <Input
 value={supplierName}
 onChange={(e) => setSupplierName(e.target.value)}
 placeholder="Ou digite o nome da viação / transportadora"
 className="h-11 text-xs rounded-lg"
 />
 </div>

 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground block">Estilo Visual do Ônibus</label>
 <select
 value={coachTheme}
 onChange={(e) => setCoachTheme(e.target.value as any)}
 className="w-full h-11 px-3 rounded-lg border border-border bg-background text-xs font-semibold"
 >
 <option value="modern_light">Moderno Claro (Padrão)</option>
 <option value="executive_dark">Executivo Escuro</option>
 <option value="panoramic_vip">Panorâmico VIP (DD)</option>
 </select>
 </div>

 <div className="space-y-2">
 <label className="text-xs font-bold text-foreground block">Zoom do Canvas ({canvasZoom}%)</label>
 <div className="flex items-center gap-2">
 <Button
 type="button"
 variant="outline"
 onClick={() => setCanvasZoom((z) => Math.max(75, z - 25))}
 className="h-11 min-h-11 px-3 rounded-lg text-xs gap-1"
 >
 <ZoomOut className="size-4" />
 </Button>
 <Button
 type="button"
 variant="outline"
 onClick={() => setCanvasZoom(100)}
 className="h-11 min-h-11 px-3 rounded-lg text-xs font-mono"
 >
 {canvasZoom}%
 </Button>
 <Button
 type="button"
 variant="outline"
 onClick={() => setCanvasZoom((z) => Math.min(125, z + 25))}
 className="h-11 min-h-11 px-3 rounded-lg text-xs gap-1"
 >
 <ZoomIn className="size-4" />
 </Button>
 </div>
 </div>

 <div className="md:col-span-3 flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
 <span className="text-xs font-bold text-muted-foreground mr-2">Comodidades visíveis ao cliente:</span>
 {["Ar-condicionado", "Banheiro WC", "Wi-Fi a bordo", "Tomada USB", "Água / Frigobar", "Cafeteira", "Sala VIP", "Leito Total 180°"].map((item) => {
 const active = amenitiesSummary.includes(item);
 return (
 <Button
 key={item}
 type="button"
 variant={active ? "default" : "outline"}
 onClick={() =>
 setAmenitiesSummary((prev) =>
 prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
 )
 }
 className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold"
 >
 {item}
 </Button>
 );
 })}
 </div>
 <div className="md:col-span-3 pt-2 border-t border-border/60">
 <MediaGalleryField
 label="Fotos & Vídeos Reais do Ônibus (Bucket · Visível ao Cliente na Reserva)"
 items={coachPhotos}
 onChange={setCoachPhotos}
 />
 </div>
 </div>

 {previewClientMode ? (
 <div className="p-6 rounded-2xl border border-border bg-muted/20">
 <BusSeatMap2D
 layout={{
 layout_id: layout.id,
 name: name || layout.name,
 vehicle_type: layout.vehicle_type || "bus",
 supplier_name: supplierName || null,
 coach_theme: coachTheme,
 amenities_summary: amenitiesSummary,
 coach_photos: coachPhotos,
 rows,
 cols,
 is_double_decker: isDoubleDecker,
 deck1_label: isDoubleDecker ? "Piso Inferior" : "Salão Principal",
 deck2_label: isDoubleDecker ? "Piso Superior" : null,
 seat_map: seatMap,
 }}
 reservations={[]}
 mode="checkout"
 viewerRole="public"
 pricingPolicy={{ seat_selection_mode: "free", default_seat_fee_cents: 0, require_payment_to_select_seat: true, seat_hold_minutes: 15 }}
 />
 </div>
 ) : null}

 {/* ── 2. Studio 2-Pane: Painel Esquerdo (Elementos & Categorias) + Canvas Direito (Frame com Zoom) ── */}
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
 <div className="lg:col-span-4 space-y-4">
 {/* Ferramentas de Pintura */}
 <div className="p-4 rounded-lg bg-card border border-border space-y-3">
 <div className="flex flex-wrap items-center justify-between gap-2">
 <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider font-mono">
 Ferramenta de Pintura & Dimensões
 </span>
 <div className="flex flex-wrap items-center gap-2">
 <button
 type="button"
 onClick={() => setInspectMode((v) => !v)}
 className={cn(
 "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring h-11 min-h-11 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer",
 inspectMode
 ? "border-primary bg-primary text-primary-foreground"
 : "border-border bg-background text-foreground hover:bg-muted",
 )}
 >
 {inspectMode ? "Modo: Editar Poltrona" : "Modo: Pintar Grade"}
 </button>
 <div className="flex items-center gap-1 bg-muted p-1 rounded-lg border border-border text-xs">
 <span className="px-2 font-mono text-muted-foreground">Linhas:</span>
 <button
 type="button"
 onClick={() => setRows((r: number) => Math.max(2, r - 1))}
 className="h-11 min-h-11 w-11 rounded-md bg-background border border-border font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 aria-label="Remover linha"
 >
 -
 </button>
 <span className="px-2 font-mono font-bold">{rows}</span>
 <button
 type="button"
 onClick={() => setRows((r: number) => Math.min(24, r + 1))}
 className="h-11 min-h-11 w-11 rounded-md bg-background border border-border font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 aria-label="Adicionar linha"
 >
 +
 </button>
 </div>
 <div className="flex items-center gap-1 bg-muted p-1 rounded-lg border border-border text-xs">
 <span className="px-2 font-mono text-muted-foreground">Colunas:</span>
 <button
 type="button"
 onClick={() => setCols((c: number) => Math.max(3, c - 1))}
 className="h-11 min-h-11 w-11 rounded-md bg-background border border-border font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 aria-label="Remover coluna"
 >
 -
 </button>
 <span className="px-2 font-mono font-bold">{cols}</span>
 <button
 type="button"
 onClick={() => setCols((c: number) => Math.min(6, c + 1))}
 className="h-11 min-h-11 w-11 rounded-md bg-background border border-border font-bold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
 aria-label="Adicionar coluna"
 >
 +
 </button>
 </div>
 <button
 type="button"
 onClick={() => {
 setIsDoubleDecker((prev) => {
 const next = !prev;
 if (!next) setActiveDeck(1);
 return next;
 });
 }}
 className={cn(
 "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring h-11 min-h-11 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer",
 isDoubleDecker
 ? "border-primary bg-secondary text-foreground"
 : "border-border bg-background text-muted-foreground hover:text-foreground",
 )}
 >
 {isDoubleDecker ? "Double Decker (2 Pisos)" : "Piso Único"}
 </button>
 </div>
 {isDoubleDecker && (
 <div className="flex items-center gap-1 bg-muted p-1 rounded-lg border border-border">
 <button
 type="button"
 onClick={() => setActiveDeck(1)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "h-11 min-h-11 px-3 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer",
 activeDeck === 1
 ? "bg-primary text-primary-foreground"
 : "text-muted-foreground hover:text-foreground"
 )}
 >
 Piso 1
 </button>
 <button
 type="button"
 onClick={() => setActiveDeck(2)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "h-11 min-h-11 px-3 rounded-lg text-xs font-bold transition-colors duration-200 cursor-pointer",
 activeDeck === 2
 ? "bg-primary text-primary-foreground"
 : "text-muted-foreground hover:text-foreground"
 )}
 >
 Piso 2
 </button>
 </div>
 )}
 </div>

 <div className="flex flex-wrap items-center gap-2">
 {TOOL_OPTIONS.map((tool) => {
 const isSelected = activeTool === tool.type;
 return (
 <button
 key={tool.type}
 type="button"
 onClick={() => setActiveTool(tool.type)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold border transition-colors duration-200 cursor-pointer flex items-center gap-2",
 isSelected
 ? "border-primary bg-secondary text-foreground font-bold"
 : "border-border bg-background text-foreground hover:bg-muted"
 )}
 >
 <span
 className={cn(
 "size-2.5 rounded-full inline-block",
 tool.type === "seat" && "bg-primary",
 tool.type === "aisle" && "bg-muted-foreground",
 tool.type === "wc" && "bg-warning",
 tool.type === "door" && "bg-emerald-600",
 tool.type === "driver" && "bg-indigo-600",
 tool.type === "guide" && "bg-violet-600",
 tool.type === "stairs" && "bg-slate-600",
 tool.type === "frigobar" && "bg-sky-500",
 tool.type === "geladeira" && "bg-cyan-500",
 tool.type === "cafeteira" && "bg-warning",
 tool.type === "kitchen" && "bg-warning",
 tool.type === "vip_room" && "bg-purple-500",
 tool.type === "hall" && "bg-muted-foreground",
 tool.type === "empty" && "border border-border"
 )}
 />
 {tool.label}
 </button>
 );
 })}
 </div>
 </div>

 {/* Categorias de Poltrona */}
 <div className="p-4 rounded-lg bg-card border border-border space-y-3">
 <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider font-mono">
 Categoria de Poltrona
 </span>
 <div className="flex flex-wrap items-center gap-2">
 {CATEGORY_OPTIONS.map((cat) => {
 const isSelected = activeCategory === cat.key;
 return (
 <button
 key={cat.key}
 type="button"
 onClick={() => setActiveCategory(cat.key)}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "h-11 min-h-11 px-3 rounded-lg text-xs font-semibold border transition-colors duration-200 cursor-pointer flex items-center gap-2",
 isSelected
 ? "border-primary bg-secondary text-foreground font-bold"
 : "border-border bg-background text-foreground hover:bg-muted"
 )}
 >
 <span className={cn("size-2 rounded-full", cat.dotColor)} />
 {cat.label}
 </button>
 );
 })}
 </div>
 </div>
 </div>

 {/* ── 3. Canvas Direito: Chassi Virtual do Veículo 2D em Frame com Zoom ── */}
 <div className="lg:col-span-8">
 <div className="tab-list flex flex-col items-center justify-center p-6 sm:p-10 rounded-2xl bg-muted border border-border overflow-x-auto no-scrollbar">
 <div
   className="transition-transform duration-200 motion-reduce:transition-none"
   style={{ transform: `scale(${canvasZoom / 100})`, transformOrigin: "top center" }}
 >
 <div className="text-xs font-mono text-muted-foreground mb-4 flex items-center gap-2">
 <Info className="size-3.5" />
 <span>
 {isDoubleDecker
 ? `Visualizando Piso ${activeDeck} · Clique nas células para pintar. Shift+Clique para propriedades.`
 : "Clique nas células para alternar. Shift+Clique em um assento para propriedades."}
 </span>
 </div>

 {/* Carroceria do Ônibus */}
 <div className="relative w-fit rounded-2xl border-4 border-border bg-card p-6 sm:p-8 flex flex-col items-center space-y-4 min-w-72 sm:min-w-80">
 {/* Para-brisa Dianteiro */}
 <div className="w-full h-9 rounded-t-lg bg-muted border-2 border-border flex items-center justify-center text-xs font-mono font-bold text-foreground uppercase tracking-widest">
 Frente / Para-brisa {isDoubleDecker ? `(Piso ${activeDeck})` : ""}
 </div>

 {/* Matriz de Assentos */}
 <div
 className="grid gap-3"
 style={{
 gridTemplateColumns: `repeat(${cols}, minmax(44px, 52px))`,
 }}
 >
 {Array.from({ length: rows }).map((_, r) =>
 Array.from({ length: cols }).map((_, c) => {
 const cell = seatMap.find(
 (item) => item.r === r && item.c === c && item.deck === activeDeck
 );
 const cellType: SeatElementType = cell?.type || "empty";
 const isAccessible = cell?.status === "accessible";
 const isBlocked = cell?.status === "blocked";

 return (
 <button
 key={`${r}-${c}`}
 type="button"
 onClick={(e) => handleCellClick(r, c, e)}
 title={`Linha ${r + 1}, Coluna ${c + 1}: ${cell?.label || cellType} (${cell?.category || ""})`}
 className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", 
 "size-11 sm:size-12 rounded-lg flex flex-col items-center justify-center font-bold text-xs transition-colors duration-200 cursor-pointer select-none",
 // Estilização por Tipo
 cellType === "seat" &&
 !isAccessible &&
 !isBlocked &&
 (cell?.category === "leito_cama"
 ? "bg-muted text-warning-strong border border-border"
 : cell?.category === "leito"
 ? "bg-primary text-primary-foreground border border-primary"
 : cell?.category === "semi_leito"
 ? "bg-emerald-700 text-emerald-50 border border-emerald-800"
 : "bg-primary text-primary-foreground border border-primary"),
 cellType === "seat" &&
 isAccessible &&
 "bg-sky-700 text-sky-50 border-2 border-sky-900 dark:border-sky-300",
 cellType === "seat" &&
 isBlocked &&
 "bg-muted text-muted-foreground border border-border",
 cellType === "aisle" &&
 "bg-muted border border-dashed border-border text-muted-foreground hover:bg-accent",
 cellType === "wc" &&
 "bg-muted text-warning-strong border border-border font-mono text-xs",
 cellType === "door" &&
 "bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs",
 cellType === "driver" &&
 "bg-indigo-50 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 text-xs",
 cellType === "guide" &&
 "bg-violet-50 dark:bg-violet-950 text-violet-800 dark:text-violet-200 border border-violet-200 dark:border-violet-800 text-xs",
 cellType === "stairs" &&
 "bg-secondary text-secondary-foreground border border-border text-xs",
 cellType === "empty" &&
 "border border-border bg-background hover:border-primary text-transparent hover:text-muted-foreground text-xs"
 )}
 >
 {cellType === "seat" ? (
 <>
 <span className="font-mono text-xs leading-none">{cell?.label || `${r + 1}`}</span>
 <span className="text-xs opacity-80 uppercase tracking-tighter mt-1">
 {isAccessible ? "PCD" : isBlocked ? "BLQ" : cell?.category ? cell.category.substring(0, 4) : "EXEC"}
 </span>
 </>
 ) : cellType === "aisle" ? (
 <span className="text-xs">·</span>
 ) : (
 cell?.label || cellType
 )}
 </button>
 );
 })
 )}
 </div>

 {/* Traseira do Ônibus */}
 <div className="w-full h-5 rounded-b-lg bg-muted/60 border-t border-border flex items-center justify-center text-xs font-mono text-muted-foreground uppercase tracking-wider">
 Traseira do Veículo
 </div>
 </div>
 </div>
 </div>
 </div>
 </div>

 {/* ── Sheet de Detalhes da Poltrona (Shift+Clique) ── */}
 <Sheet open={!!selectedSeat} onOpenChange={(open) => !open && setSelectedSeat(null)}>
 <SheetContent
   side="right"
   size="wide"
   className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl p-6 flex flex-col justify-between overflow-y-auto"
 >
 <div>
 <SheetHeader>
 <SheetTitle className="text-base font-bold">Configurar Poltrona</SheetTitle>
 <SheetDescription className="text-xs text-muted-foreground">
 Ajuste o número de identificação, categoria de conforto e status especial.
 </SheetDescription>
 </SheetHeader>

 <div className="space-y-4 py-4 text-xs">
 <div>
 <label className="text-xs font-semibold text-foreground">Identificação / Número</label>
 <Input
 value={seatLabel}
 onChange={(e) => setSeatLabel(e.target.value)}
 className="mt-1 font-mono rounded-lg h-9"
 placeholder="Ex: 01, 02, 14A..."
 />
 </div>

 <div>
 <label className="text-xs font-semibold text-foreground">Categoria de Conforto</label>
 <select
 value={seatCategory}
 onChange={(e) => setSeatCategory(e.target.value as any)}
 className="w-full h-9 mt-1 px-3 rounded-lg border border-border bg-background text-xs font-semibold"
 >
 {CATEGORY_OPTIONS.map((c) => (
 <option key={c.key} value={c.key}>
 {c.label}
 </option>
 ))}
 </select>
 </div>

 <div>
 <label className="text-xs font-semibold text-foreground">Status / Acessibilidade</label>
 <select
 value={seatStatus}
 onChange={(e) => setSeatStatus(e.target.value as any)}
 className="w-full h-11 mt-1 px-3 rounded-lg border border-border bg-background text-xs font-semibold"
 >
 <option value="available">Disponível para Venda</option>
 <option value="accessible">Acessível / PCD (Prioritário)</option>
 <option value="blocked">Bloqueado / Reservado para Staff</option>
 </select>
 </div>

 <div>
 <label className="text-xs font-semibold text-foreground">Taxa Adicional desta Poltrona (R$)</label>
 <Input
 value={seatFeeReais}
 onChange={(e) => setSeatFeeReais(e.target.value)}
 className="mt-1 font-mono rounded-lg h-11"
 placeholder="0.00 (opcional — sobrescreve taxa padrão)"
 />
 </div>
 </div>
 </div>

 <SheetFooter className="pt-4 border-t border-border/60">
 <Button variant="outline" onClick={() => setSelectedSeat(null)} className="rounded-lg text-xs font-bold">
 Cancelar
 </Button>
 <Button onClick={handleSaveSeatDetail} className="rounded-lg text-xs font-bold">
 Confirmar
 </Button>
 </SheetFooter>
 </SheetContent>
 </Sheet>

 {/* ── Sheet de Presets Prontos de Ônibus (10 Modelos Brasileiros) ── */}
 <Sheet open={presetModalOpen} onOpenChange={setPresetModalOpen}>
 <SheetContent side="right" size="wide" className="w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl p-6 flex flex-col justify-between overflow-y-auto">
 <div>
 <SheetHeader>
 <SheetTitle className="text-base font-bold">Modelos Prontos de Frota ({FLEET_MODEL_PRESETS.length})</SheetTitle>
 <SheetDescription className="text-xs text-muted-foreground">
 Selecione um layout fiel com contagem exata de poltronas conforme chassi e carroceria.
 </SheetDescription>
 </SheetHeader>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4">
 {FLEET_MODEL_PRESETS.map((preset) => (
 <button
 key={preset.id}
 type="button"
 onClick={() => handleApplyPreset(preset.id)}
 className={cn(
 "p-4 rounded-lg border text-left transition-colors duration-200 cursor-pointer space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
 preset.id === "dd_43_leito"
 ? "border-2 border-primary/50 bg-primary/5 hover:border-primary sm:col-span-2"
 : "border-border hover:border-primary hover:bg-muted/40",
 )}
 >
 <div className="font-bold text-sm text-foreground flex items-center justify-between gap-2">
 <span className="inline-flex items-center gap-2">
 {preset.isDoubleDecker ? (
 <Layers className="size-4 text-primary shrink-0" />
 ) : (
 <Bus className="size-4 text-primary shrink-0" />
 )}
 <span>{preset.name}</span>
 </span>
 <Badge variant="outline" className="text-2xs font-mono shrink-0">
 {preset.layoutRatio}
 </Badge>
 </div>
 <p className="text-xs text-muted-foreground">{preset.subtitle}</p>
 </button>
 ))}
 </div>
 </div>

 <SheetFooter className="pt-4 border-t border-border/60">
 <Button variant="outline" onClick={() => setPresetModalOpen(false)} className="rounded-lg text-xs font-bold">
 Fechar
 </Button>
 </SheetFooter>
 </SheetContent>
 </Sheet>
 </div>
 );
}
