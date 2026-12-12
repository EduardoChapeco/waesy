import React, { useState, useEffect, useCallback } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  scheduleWhatsAppMessage,
  listScheduledWhatsAppMessages,
  cancelScheduledWhatsAppMessage,
} from "@/services/chat-operations.functions";
import { toast } from "sonner";
import { CalendarClock, Loader2, RefreshCw, Send, Trash2 } from "lucide-react";

interface ScheduledMessageItem {
  id: string;
  thread_id?: string | null;
  recipient_phone: string;
  message_text: string;
  scheduled_for: string;
  status: string;
}

interface ScheduleWhatsAppMessageModalProps {
  isOpen: boolean;
  open?: boolean;
  onClose: () => void;
  threadId?: string | null;
  storeId?: string;
  recipientPhone: string;
  recipientName?: string;
}

export function ScheduleWhatsAppMessageModal({
  isOpen,
  open,
  onClose,
  threadId,
  storeId,
  recipientPhone,
  recipientName = "Cliente",
}: ScheduleWhatsAppMessageModalProps) {
  const effectiveOpen = open ?? isOpen;
  const [messageText, setMessageText] = useState("");
  const [date, setDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [time, setTime] = useState("09:00");
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduledItems, setScheduledItems] = useState<ScheduledMessageItem[]>([]);
  const [isLoadingScheduled, setIsLoadingScheduled] = useState(false);
  const [scheduledError, setScheduledError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadScheduledMessages = useCallback(async () => {
    if (!effectiveOpen || !threadId) {
      setScheduledItems([]);
      setScheduledError(null);
      return;
    }
    setIsLoadingScheduled(true);
    setScheduledError(null);
    try {
      const rows = await listScheduledWhatsAppMessages({
        data: {
          threadId,
          ...(storeId ? { storeId } : {}),
        },
      });
      const pending = (Array.isArray(rows) ? rows : []).filter(
        (item: any) => item?.status === "scheduled",
      ) as ScheduledMessageItem[];
      setScheduledItems(pending);
    } catch (err: any) {
      setScheduledError(err?.message || "Não foi possível carregar agendamentos.");
    } finally {
      setIsLoadingScheduled(false);
    }
  }, [effectiveOpen, threadId, storeId]);

  useEffect(() => {
    if (effectiveOpen && threadId) {
      void loadScheduledMessages();
    } else if (!effectiveOpen) {
      setScheduledItems([]);
      setScheduledError(null);
    }
  }, [effectiveOpen, threadId, loadScheduledMessages]);

  const handleCancelScheduled = async (id: string) => {
    setCancellingId(id);
    try {
      await cancelScheduledWhatsAppMessage({
        data: {
          id,
          ...(storeId ? { storeId } : {}),
        },
      });
      setScheduledItems((prev) => prev.filter((item) => item.id !== id));
      toast.success("Mensagem agendada cancelada.");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao cancelar agendamento.");
    } finally {
      setCancellingId(null);
    }
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim()) {
      toast.error("Digite o texto da mensagem a ser agendada.");
      return;
    }

    try {
      setIsScheduling(true);
      const scheduledDateTime = new Date(`${date}T${time}:00`).toISOString();

      await scheduleWhatsAppMessage({
        data: {
          threadId: threadId || null,
          ...(storeId ? { storeId } : {}),
          recipientPhone,
          messageText: messageText.trim(),
          scheduledFor: scheduledDateTime,
        },
      });

      toast.success("Mensagem programada com sucesso!");
      setMessageText("");
      if (threadId) {
        await loadScheduledMessages();
      } else {
        onClose();
      }
    } catch (err: any) {
      toast.error(err?.message || "Erro ao agendar mensagem.");
    } finally {
      setIsScheduling(false);
    }
  };

  return (
    <Dialog open={effectiveOpen} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="sm:max-w-md rounded-2xl bg-card border border-border">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <CalendarClock className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-foreground">
                Agendar Mensagem WhatsApp
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Programar envio automático para {recipientName} ({recipientPhone}).
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSchedule} className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">
                Data do Envio
              </Label>
              <Input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                min={new Date().toISOString().slice(0, 10)}
                className="h-11 rounded-xl text-xs focus-visible:ring-2 focus-visible:ring-primary"
                required
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-foreground">
                Horário
              </Label>
              <Input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="h-11 rounded-xl text-xs focus-visible:ring-2 focus-visible:ring-primary"
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">
              Mensagem de Follow-up
            </Label>
            <Textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Ex: Olá! Passando para checar se você conseguiu avaliar a proposta enviada ontem..."
              rows={4}
              className="rounded-xl text-xs focus-visible:ring-2 focus-visible:ring-primary resize-none"
              required
            />
          </div>

          {threadId && (
            <div className="space-y-2 pt-2 border-t border-border/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Envios Pendentes ({scheduledItems.length})
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isLoadingScheduled}
                  onClick={() => void loadScheduledMessages()}
                  className="h-11 sm:h-8 min-h-11 sm:min-h-8 px-2 rounded-lg text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label="Atualizar envios agendados"
                >
                  <RefreshCw className={isLoadingScheduled ? "size-3.5 animate-spin motion-reduce:animate-none" : "size-3.5"} />
                </Button>
              </div>

              {isLoadingScheduled ? (
                <div className="rounded-xl border border-border/60 bg-muted/30 p-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                  <span>Carregando agendamentos...</span>
                </div>
              ) : scheduledError ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
                  <span>{scheduledError}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadScheduledMessages()}
                    className="h-11 sm:h-8 min-h-11 sm:min-h-8 rounded-lg text-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    Tentar novamente
                  </Button>
                </div>
              ) : scheduledItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                  Nenhuma mensagem pendente agendada para esta conversa.
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                  {scheduledItems.map((item) => {
                    const formattedWhen = item.scheduled_for
                      ? new Intl.DateTimeFormat("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(item.scheduled_for))
                      : "—";
                    const isCancelling = cancellingId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-border/70 bg-muted/20 p-3 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className="font-mono font-semibold text-primary block">
                            {formattedWhen}
                          </span>
                          <p className="text-foreground line-clamp-2 break-words">
                            {item.message_text}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isCancelling}
                          onClick={() => void handleCancelScheduled(item.id)}
                          className="h-11 sm:h-8 min-h-11 sm:min-h-8 px-3 rounded-lg text-xs font-semibold text-destructive hover:text-destructive shrink-0 gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          {isCancelling ? (
                            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                          <span>Cancelar</span>
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isScheduling}
              className="h-11 rounded-xl text-xs font-semibold px-4 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
            >
              Fechar
            </Button>
            <Button
              type="submit"
              variant="default"
              disabled={isScheduling}
              className="h-11 rounded-xl text-xs font-semibold px-5 gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
            >
              {isScheduling ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Send className="size-4" />
              )}
              <span>Agendar Envio</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
