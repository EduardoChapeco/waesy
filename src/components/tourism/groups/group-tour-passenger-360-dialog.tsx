import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  MessageCircle,
  ScanLine,
  Send,
  ShieldCheck,
  Ticket,
  Trash,
  Upload,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { formatMoney } from "@/lib/money";
import {
  computeDocumentValidityStatus,
  type SeatReservationRecord,
} from "@/lib/tourism/bus-seat-engine";
import { extractIdentityDocumentOcr } from "@/services/multimodal-ocr.functions";
import { dispatchDocumentViaStoreWhatsApp } from "@/services/whatsapp-messaging.functions";
import { openOrCreateWhatsAppThreadForLead } from "@/services/chat-quick-actions.functions";
import type { SeatCell } from "@/services/vehicle-layouts.functions";

export interface Passenger360FormState {
  passengerName: string;
  passengerDoc: string;
  passengerPhone: string;
  passengerEmail: string;
  passengerBirthDate: string;
  documentType: string;
  documentExpiry: string;
  documentStatus: "missing" | "valid" | "warning_6m" | "expired";
  boardingPoint: string;
  paymentMethod: "pix" | "credit_card" | "cash" | "carne";
  paymentStatus: "paid" | "deposit_paid" | "pending";
  amountPaidReais: string;
  chargeSeatFee: boolean;
  syncWithCentralCash: boolean;
}

interface GroupTourPassenger360DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tourId?: string;
  tourTitle: string;
  destination: string;
  departureDate?: string | null;
  departureTime?: string | null;
  returnDate?: string | null;
  priceCents: number;
  selectedSeatNum: number | null;
  selectedCell: SeatCell | null;
  selectedReservation: SeatReservationRecord | null;
  selectedFeeCents: number;
  form: Passenger360FormState;
  onChangeForm: (patch: Partial<Passenger360FormState>) => void;
  submitting: boolean;
  onSave: () => Promise<void>;
  onRelease: () => Promise<void>;
  onOpenVoucher: () => void;
}

export function GroupTourPassenger360Dialog({
  open,
  onOpenChange,
  tourId,
  tourTitle,
  destination,
  departureDate,
  departureTime,
  returnDate,
  priceCents,
  selectedSeatNum,
  selectedCell,
  selectedReservation,
  selectedFeeCents,
  form,
  onChangeForm,
  submitting,
  onSave,
  onRelease,
  onOpenVoucher,
}: GroupTourPassenger360DialogProps) {
  const [activeTab, setActiveTab] = useState<"reserva" | "documentos" | "whatsapp">("reserva");
  const [ocrLoading, setOcrLoading] = useState(false);
  const [waLoadingAction, setWaLoadingAction] = useState<string | null>(null);

  useEffect(() => {
    if (open) setActiveTab("reserva");
  }, [open, selectedSeatNum]);

  const seatLabel = `P-${String(selectedSeatNum || 0).padStart(2, "0")}`;
  const computedDocStatus = computeDocumentValidityStatus(
    form.passengerDoc,
    form.documentExpiry,
    returnDate || departureDate,
  );

  const handleOcrFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setOcrLoading(true);
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || "");
          const idx = result.indexOf(",");
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
        reader.readAsDataURL(file);
      });

      const res: any = await extractIdentityDocumentOcr({
        data: {
          base64,
          mimeType: file.type || "image/jpeg",
          fileName: file.name,
        } as any,
      });

      const extracted = res?.data || res;
      if (!extracted) {
        toast.error("Não foi possível extrair dados do documento.");
        return;
      }

      const nextDoc = extracted.document_number || extracted.cpf || form.passengerDoc;
      const nextExpiry = extracted.document_expiry || form.documentExpiry;
      const nextStatus = computeDocumentValidityStatus(nextDoc, nextExpiry, returnDate || departureDate);

      onChangeForm({
        passengerName: extracted.full_name || form.passengerName,
        passengerDoc: nextDoc,
        documentType: extracted.document_type || form.documentType || "rg",
        documentExpiry: nextExpiry || "",
        passengerBirthDate: extracted.birth_date || form.passengerBirthDate,
        documentStatus: nextStatus,
      });

      if (nextStatus === "expired") {
        toast.error("Documento vencido detectado pelo OCR!");
      } else if (nextStatus === "warning_6m") {
        toast.warning("Atenção: documento com menos de 6 meses de validade após o retorno.");
      } else {
        toast.success("Documento lido via OCR e validado com sucesso!");
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao executar OCR no documento.");
    } finally {
      setOcrLoading(false);
      e.target.value = "";
    }
  };

  const handleWhatsAppDispatch = async (
    actionKey: "voucher" | "docs" | "details",
  ) => {
    const phone = form.passengerPhone.replace(/\D/g, "");
    if (!phone) {
      toast.error("Informe o telefone/WhatsApp do passageiro primeiro.");
      return;
    }

    const customerName = form.passengerName.trim() || "Passageiro";
    let customMessage = "";
    if (actionKey === "voucher") {
      customMessage = `Olá ${customerName}! Seu voucher da viagem "${tourTitle}" (${destination}) está confirmado. Poltrona: ${seatLabel}${selectedReservation?.voucher_code ? ` · Código: ${selectedReservation.voucher_code}` : ""}. Saída: ${departureDate || "A definir"} ${departureTime || ""}.`;
    } else if (actionKey === "docs") {
      const reason =
        computedDocStatus === "expired"
          ? "identificamos que o documento cadastrado está vencido"
          : computedDocStatus === "warning_6m"
            ? "identificamos que o documento possui menos de 6 meses de validade"
            : "precisamos da foto do seu documento (RG/CNH/Passaporte) para liberar o manifesto ANTT";
      customMessage = `Olá ${customerName}! Para sua viagem "${tourTitle}" (Poltrona ${seatLabel}), ${reason}. Pode nos enviar por aqui?`;
    } else {
      customMessage = `Olá ${customerName}! Resumo do seu embarque para "${tourTitle}" (${destination}): Poltrona ${seatLabel} · Saída ${departureDate || "A definir"} às ${departureTime || "A definir"} · Embarque: ${form.boardingPoint || "A confirmar"}.`;
    }

    try {
      setWaLoadingAction(actionKey);
      const res = await dispatchDocumentViaStoreWhatsApp({
        data: {
          phone,
          customerName,
          documentType: "voucher",
          documentTitle: `${tourTitle} · ${seatLabel}`,
          customMessage,
          referenceId: selectedReservation?.id || tourId,
        } as any,
      });

      if ((res as any)?.success) {
        toast.success("Mensagem enviada via WhatsApp oficial da agência!");
      } else {
        const waUrl = `https://wa.me/${phone.startsWith("55") ? phone : `55${phone}`}?text=${encodeURIComponent(customMessage)}`;
        window.open(waUrl, "_blank", "noopener,noreferrer");
        toast.info("WhatsApp nativo offline — aberto no WhatsApp Web.");
      }
    } catch {
      const waUrl = `https://wa.me/${phone.startsWith("55") ? phone : `55${phone}`}?text=${encodeURIComponent(customMessage)}`;
      window.open(waUrl, "_blank", "noopener,noreferrer");
      toast.info("Aberto no WhatsApp Web para envio imediato.");
    } finally {
      setWaLoadingAction(null);
    }
  };

  const handleOpenChatThread = async () => {
    if (selectedReservation?.lead_id) {
      try {
        setWaLoadingAction("chat");
        const res: any = await openOrCreateWhatsAppThreadForLead({
          data: { leadId: selectedReservation.lead_id },
        });
        if (res?.threadId) {
          window.open(`/workspace/chat?thread=${res.threadId}`, "_blank", "noopener,noreferrer");
          return;
        }
      } catch {
        // fallback abaixo
      } finally {
        setWaLoadingAction(null);
      }
    }
    window.open("/workspace/chat", "_blank", "noopener,noreferrer");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl sm:rounded-xl p-6 bg-card border-border max-h-screen overflow-y-auto pt-safe-modal">
        <DialogHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <DialogTitle className="text-base font-bold text-foreground">
              Painel 360° · Poltrona {seatLabel}
              {selectedCell?.deck === 2 ? " (Piso Sup.)" : ""}
            </DialogTitle>
            <div className="flex items-center gap-2">
              {computedDocStatus === "valid" && (
                <Badge variant="outline" className="text-2xs text-emerald-700 dark:text-emerald-300 border-emerald-500/40 gap-1">
                  <CheckCircle2 className="size-3" /> Doc OK
                </Badge>
              )}
              {computedDocStatus === "warning_6m" && (
                <Badge variant="outline" className="text-2xs text-warning-strong border-warning/50 gap-1">
                  <AlertTriangle className="size-3" /> Validade &lt; 6m
                </Badge>
              )}
              {(computedDocStatus === "expired" || computedDocStatus === "missing") && (
                <Badge variant="destructive" className="text-2xs gap-1">
                  <AlertTriangle className="size-3" />
                  {computedDocStatus === "expired" ? "Doc Vencido" : "Sem Documento"}
                </Badge>
              )}
              {selectedReservation?.voucher_code && (
                <Badge variant="outline" className="font-mono text-2xs">
                  {selectedReservation.voucher_code}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 pt-1">
            {(
              [
                { id: "reserva", label: "Reserva & Compra", icon: Ticket },
                { id: "documentos", label: "Documentos & OCR", icon: FileText },
                { id: "whatsapp", label: "Atalhos WhatsApp", icon: MessageCircle },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <Button
                  key={tab.id}
                  type="button"
                  variant={activeTab === tab.id ? "default" : "outline"}
                  onClick={() => setActiveTab(tab.id)}
                  className="h-11 min-h-11 px-3 rounded-lg text-xs font-semibold gap-2 focus-visible:ring-2"
                >
                  <Icon className="size-3.5" />
                  <span>{tab.label}</span>
                </Button>
              );
            })}
          </div>
        </DialogHeader>

        {activeTab === "reserva" && (
          <div className="space-y-4 pt-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Nome do Passageiro *</Label>
              <Input
                placeholder="Nome completo"
                value={form.passengerName}
                onChange={(e) => onChangeForm({ passengerName: e.target.value })}
                className="h-11 text-xs rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">CPF / RG / Passaporte</Label>
                <Input
                  placeholder="Documento do passageiro"
                  value={form.passengerDoc}
                  onChange={(e) => onChangeForm({ passengerDoc: e.target.value })}
                  className="h-11 text-xs rounded-lg font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Telefone / WhatsApp</Label>
                <Input
                  placeholder="(49) 99999-9999"
                  value={form.passengerPhone}
                  onChange={(e) => onChangeForm({ passengerPhone: e.target.value })}
                  className="h-11 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">E-mail (Voucher Digital)</Label>
                <Input
                  type="email"
                  placeholder="cliente@email.com"
                  value={form.passengerEmail}
                  onChange={(e) => onChangeForm({ passengerEmail: e.target.value })}
                  className="h-11 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Ponto de Embarque</Label>
                <Input
                  placeholder="Rodoviária, Praça Central..."
                  value={form.boardingPoint}
                  onChange={(e) => onChangeForm({ boardingPoint: e.target.value })}
                  className="h-11 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Valor do pacote</span>
                <strong className="font-mono text-foreground">{formatMoney(priceCents)}</strong>
              </div>
              {selectedFeeCents > 0 && (
                <div className="flex items-center justify-between text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <Switch
                      checked={form.chargeSeatFee}
                      onCheckedChange={(v) => onChangeForm({ chargeSeatFee: v })}
                    />
                    <span>Cobrar taxa da poltrona</span>
                  </label>
                  <strong className="font-mono text-primary">
                    {form.chargeSeatFee ? `+${formatMoney(selectedFeeCents)}` : "Isenta"}
                  </strong>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <div className="space-y-1">
                  <Label className="text-2xs font-bold">Forma de Pagamento</Label>
                  <select
                    value={form.paymentMethod}
                    onChange={(e) => onChangeForm({ paymentMethod: e.target.value as any })}
                    className="w-full h-11 rounded-lg border border-input bg-background px-3 text-xs"
                  >
                    <option value="pix">PIX</option>
                    <option value="credit_card">Cartão</option>
                    <option value="cash">Dinheiro</option>
                    <option value="carne">Carnê / Boleto</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-2xs font-bold">Status Financeiro</Label>
                  <select
                    value={form.paymentStatus}
                    onChange={(e) => onChangeForm({ paymentStatus: e.target.value as any })}
                    className="w-full h-11 rounded-lg border border-input bg-background px-3 text-xs"
                  >
                    <option value="paid">Pago integral</option>
                    <option value="deposit_paid">Sinal pago</option>
                    <option value="pending">Pendente</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-2xs font-bold">Valor Recebido (R$)</Label>
                  <Input
                    value={form.amountPaidReais}
                    onChange={(e) => onChangeForm({ amountPaidReais: e.target.value })}
                    placeholder="0.00"
                    className="h-11 text-xs rounded-lg font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
                <span className="text-2xs text-muted-foreground">
                  Lançar recebimento no Caixa da Viagem + Caixa Central
                </span>
                <Switch
                  checked={form.syncWithCentralCash}
                  onCheckedChange={(v) => onChangeForm({ syncWithCentralCash: v })}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                {selectedReservation && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={submitting}
                    onClick={onRelease}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold text-destructive border-destructive/40 gap-1"
                  >
                    <Trash className="size-3.5" />
                    <span>Liberar</span>
                  </Button>
                )}
                {selectedReservation?.voucher_code && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onOpenVoucher}
                    className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-1"
                  >
                    <Ticket className="size-3.5" />
                    <span>Ver Voucher</span>
                  </Button>
                )}
              </div>

              <Button
                type="button"
                disabled={submitting}
                onClick={onSave}
                className="h-11 min-h-11 px-5 rounded-lg text-xs font-bold gap-2"
              >
                {submitting ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Check className="size-4" />
                )}
                <span>Salvar e Emitir Voucher</span>
              </Button>
            </div>
          </div>
        )}

        {activeTab === "documentos" && (
          <div className="space-y-4 pt-2 text-xs">
            <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScanLine className="size-4 text-primary" />
                  <strong className="text-xs text-foreground">Leitura Automática por OCR</strong>
                </div>
                <label className="inline-flex items-center gap-2 h-11 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-bold cursor-pointer">
                  {ocrLoading ? (
                    <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                  ) : (
                    <Upload className="size-4" />
                  )}
                  <span>{ocrLoading ? "Lendo OCR..." : "Subir RG / CNH / Passaporte"}</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleOcrFileUpload}
                    disabled={ocrLoading}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-2xs text-muted-foreground">
                A IA extrai automaticamente nome, número, nascimento e data de validade, verificando a regra de 6 meses contra o retorno da viagem.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Tipo de Documento</Label>
                <select
                  value={form.documentType}
                  onChange={(e) => onChangeForm({ documentType: e.target.value })}
                  className="w-full h-11 rounded-lg border border-input bg-background px-3 text-xs"
                >
                  <option value="rg">RG</option>
                  <option value="cnh">CNH</option>
                  <option value="passport">Passaporte</option>
                  <option value="cpf">CPF</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Data de Nascimento</Label>
                <Input
                  type="date"
                  value={form.passengerBirthDate}
                  onChange={(e) => onChangeForm({ passengerBirthDate: e.target.value })}
                  className="h-11 text-xs rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Validade do Documento</Label>
                <Input
                  type="date"
                  value={form.documentExpiry}
                  onChange={(e) =>
                    onChangeForm({
                      documentExpiry: e.target.value,
                      documentStatus: computeDocumentValidityStatus(
                        form.passengerDoc,
                        e.target.value,
                        returnDate || departureDate,
                      ),
                    })
                  }
                  className="h-11 text-xs rounded-lg"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={waLoadingAction === "docs"}
                onClick={() => handleWhatsAppDispatch("docs")}
                className="h-11 min-h-11 px-3 rounded-lg text-xs font-bold gap-2"
              >
                <Send className="size-3.5 text-primary" />
                <span>Cobrar Documento via WhatsApp</span>
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={onSave}
                className="h-11 min-h-11 px-4 rounded-lg text-xs font-bold gap-2"
              >
                <ShieldCheck className="size-4" />
                <span>Salvar Dados Documentais</span>
              </Button>
            </div>
          </div>
        )}

        {activeTab === "whatsapp" && (
          <div className="space-y-3 pt-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={waLoadingAction === "voucher"}
                onClick={() => handleWhatsAppDispatch("voucher")}
                className="h-12 min-h-11 px-4 rounded-xl text-xs font-bold justify-start gap-3"
              >
                <Ticket className="size-4 text-primary shrink-0" />
                <span>Enviar Voucher QR no WhatsApp</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={waLoadingAction === "docs"}
                onClick={() => handleWhatsAppDispatch("docs")}
                className="h-12 min-h-11 px-4 rounded-xl text-xs font-bold justify-start gap-3"
              >
                <FileText className="size-4 text-warning-strong shrink-0" />
                <span>Solicitar Documentos no WhatsApp</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={waLoadingAction === "details"}
                onClick={() => handleWhatsAppDispatch("details")}
                className="h-12 min-h-11 px-4 rounded-xl text-xs font-bold justify-start gap-3"
              >
                <Send className="size-4 text-emerald-600 shrink-0" />
                <span>Enviar Detalhes & Embarque</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={waLoadingAction === "chat"}
                onClick={handleOpenChatThread}
                className="h-12 min-h-11 px-4 rounded-xl text-xs font-bold justify-start gap-3"
              >
                <MessageCircle className="size-4 text-primary shrink-0" />
                <span>Abrir Conversa no Chat Waesy</span>
              </Button>
            </div>

            {selectedReservation?.status === "boarded" && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
                <UserCheck className="size-4 shrink-0" />
                <span>Passageiro já confirmado no check-in de embarque.</span>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
