import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, BookOpen, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/state/states";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  deleteSupportMacro,
  escalateTicketSla,
  handoverSupportTicket,
  saveSupportMacro,
  type SupportMacroItem,
  type SupportTicketItem,
} from "@/services/support-tickets.functions";
import { listTeamMembers } from "@/services/admin-team.functions";

export interface SupportMacrosAndSupervisionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  macros: SupportMacroItem[];
  onMacrosChange: (next: SupportMacroItem[]) => void;
  activeTicket?: SupportTicketItem | null;
  onTicketUpdated?: () => void | Promise<void>;
}

export function SupportMacrosAndSupervisionSheet({
  open,
  onOpenChange,
  storeId,
  macros,
  onMacrosChange,
  activeTicket,
  onTicketUpdated,
}: SupportMacrosAndSupervisionSheetProps) {
  const [title, setTitle] = useState("");
  const [shortcut, setShortcut] = useState("");
  const [body, setBody] = useState("");
  const [savingMacro, setSavingMacro] = useState(false);
  const [deletingMacroId, setDeletingMacroId] = useState<string | null>(null);

  const [targetOperatorId, setTargetOperatorId] = useState("");
  const [handoverReason, setHandoverReason] = useState("");
  const [handoverNote, setHandoverNote] = useState("");
  const [isHandingOver, setIsHandingOver] = useState(false);

  const [escalationReason, setEscalationReason] = useState("");
  const [isEscalating, setIsEscalating] = useState(false);

  const { data: teamMembers = [] } = useQuery<any[]>({
    queryKey: ["support-supervision-team", storeId],
    queryFn: async () => {
      const rows = await listTeamMembers();
      return Array.isArray(rows) ? rows : [];
    },
    enabled: open && Boolean(activeTicket?.id),
  });

  const handleSaveMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || title.trim().length < 2 || body.trim().length < 5) {
      toast.error("Informe título (mín. 2 caracteres) e texto da macro (mín. 5 caracteres).");
      return;
    }
    setSavingMacro(true);
    try {
      const saved = await saveSupportMacro({
        data: {
          store_id: storeId,
          title: title.trim(),
          shortcut: shortcut.trim() || null,
          category: "all",
          body: body.trim(),
        },
      });
      onMacrosChange([saved, ...macros.filter((m) => m.id !== saved.id)]);
      setTitle("");
      setShortcut("");
      setBody("");
      toast.success("Macro de suporte salva.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar macro.");
    } finally {
      setSavingMacro(false);
    }
  };

  const handleDeleteMacro = async (macroId: string) => {
    if (!storeId) return;
    setDeletingMacroId(macroId);
    try {
      await deleteSupportMacro({ data: { store_id: storeId, macro_id: macroId } });
      onMacrosChange(macros.filter((m) => m.id !== macroId));
      toast.success("Macro removida.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao remover macro.");
    } finally {
      setDeletingMacroId(null);
    }
  };

  const handleHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket?.id || !targetOperatorId || handoverReason.trim().length < 5) {
      toast.error("Selecione o operador e informe um motivo com pelo menos 5 caracteres.");
      return;
    }
    setIsHandingOver(true);
    try {
      await handoverSupportTicket({
        data: {
          ticket_id: activeTicket.id,
          target_operator_id: targetOperatorId,
          reason: handoverReason.trim(),
          internal_note: handoverNote.trim() || undefined,
        },
      });
      setHandoverReason("");
      setHandoverNote("");
      toast.success("Chamado transferido com nota interna registrada.");
      await onTicketUpdated?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao transferir chamado.");
    } finally {
      setIsHandingOver(false);
    }
  };

  const handleEscalateSla = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket?.id || escalationReason.trim().length < 3) {
      toast.error("Informe o motivo do aumento de prioridade.");
      return;
    }
    setIsEscalating(true);
    try {
      await escalateTicketSla({
        data: {
          ticket_id: activeTicket.id,
          escalation_reason: escalationReason.trim(),
        },
      });
      setEscalationReason("");
      toast.success("Prioridade do chamado elevada para Urgente.");
      await onTicketUpdated?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar prioridade.");
    } finally {
      setIsEscalating(false);
    }
  };

  const customMacros = macros.filter(
    (m) => !String(m.id).startsWith("default-") && !String(m.id).startsWith("macro-"),
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg p-6 overflow-y-auto space-y-6">
        <SheetHeader className="space-y-1">
          <SheetTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <BookOpen className="size-4 text-primary" />
            <span>Macros e Supervisão</span>
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Respostas rápidas, transferência de atendente e aumento de prioridade.
          </SheetDescription>
        </SheetHeader>

        {activeTicket && (
          <section className="space-y-4 pb-5 border-b border-border/60">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Supervisão · {activeTicket.ticket_code || `#${activeTicket.ticket_number}`}
              </h3>
              <Badge variant="outline" className="text-xs">
                {activeTicket.priority}
              </Badge>
            </div>

            <form onSubmit={handleHandover} className="space-y-3">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-1">
                <ArrowRightLeft className="size-3.5 text-primary" />
                <span>Transferir Responsável</span>
              </Label>
              <Select value={targetOperatorId} onValueChange={setTargetOperatorId}>
                <SelectTrigger className="h-11 min-h-11 text-xs rounded-lg">
                  <SelectValue placeholder="Selecione o operador..." />
                </SelectTrigger>
                <SelectContent>
                  {teamMembers
                    .filter((m) => m.profile_id || m.user_id || m.id)
                    .map((m) => {
                      const opId = String(m.profile_id || m.user_id || m.id);
                      const label = m.full_name || m.name || m.email || opId.slice(0, 8);
                      return (
                        <SelectItem key={opId} value={opId}>
                          {label}
                        </SelectItem>
                      );
                    })}
                </SelectContent>
              </Select>
              <Input
                value={handoverReason}
                onChange={(e) => setHandoverReason(e.target.value)}
                placeholder="Motivo da transferência (mín. 5 caracteres)..."
                className="h-11 min-h-11 text-xs rounded-lg"
              />
              <Input
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
                placeholder="Nota interna opcional para o colega..."
                className="h-11 min-h-11 text-xs rounded-lg"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={isHandingOver || !targetOperatorId || handoverReason.trim().length < 5}
                className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isHandingOver ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
                Transferir Chamado
              </Button>
            </form>

            <form onSubmit={handleEscalateSla} className="space-y-3 pt-3 border-t border-border/50">
              <Label className="text-xs font-semibold text-destructive flex items-center gap-1">
                <AlertTriangle className="size-3.5" />
                <span>Elevar para Urgente</span>
              </Label>
              <Input
                value={escalationReason}
                onChange={(e) => setEscalationReason(e.target.value)}
                placeholder="Motivo da urgência..."
                className="h-11 min-h-11 text-xs rounded-lg"
              />
              <Button
                type="submit"
                variant="destructive"
                disabled={isEscalating || escalationReason.trim().length < 3}
                className="w-full h-11 min-h-11 text-xs font-semibold rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isEscalating ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none mr-2" /> : null}
                Elevar Prioridade
              </Button>
            </form>
          </section>
        )}

        <section className="space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Nova Macro de Resposta
          </h3>
          <form onSubmit={handleSaveMacro} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Título da macro..."
                className="h-11 min-h-11 text-xs rounded-lg"
              />
              <Input
                value={shortcut}
                onChange={(e) => setShortcut(e.target.value)}
                placeholder="Atalho (ex: /reembolso)"
                className="h-11 min-h-11 text-xs rounded-lg font-mono"
              />
            </div>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Texto da resposta padronizada..."
              rows={3}
              className="text-xs rounded-lg"
            />
            <Button
              type="submit"
              disabled={savingMacro || title.trim().length < 2 || body.trim().length < 5}
              className="w-full h-11 min-h-11 text-xs font-semibold gap-2 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {savingMacro ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <Plus className="size-4" />}
              <span>Salvar Macro</span>
            </Button>
          </form>

          <div className="space-y-2 pt-2">
            <h4 className="text-xs font-bold text-foreground">
              Macros Salvas ({customMacros.length})
            </h4>
            {customMacros.length === 0 ? (
              <EmptyState
                title="Nenhuma macro personalizada"
                description="Cadastre macros da sua equipe acima para responder chamados em um clique."
              />
            ) : (
              <div className="divide-y divide-border/60 border-t border-border/60">
                {customMacros.map((macro) => (
                  <div key={macro.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-foreground">{macro.title}</span>
                        {macro.shortcut && (
                          <Badge variant="outline" className="text-xs font-mono">
                            {macro.shortcut}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2">{macro.body}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={deletingMacroId === macro.id}
                      onClick={() => void handleDeleteMacro(macro.id)}
                      aria-label={`Excluir macro ${macro.title}`}
                      className="size-11 min-h-11 min-w-11 shrink-0 text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {deletingMacroId === macro.id ? (
                        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </SheetContent>
    </Sheet>
  );
}
